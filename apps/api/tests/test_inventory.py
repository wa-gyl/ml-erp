from datetime import datetime, timedelta, timezone
from unittest.mock import Mock
from uuid import uuid4

import pytest
from test_m1 import context, login  # noqa: F401 (shared rollback fixture)

from app.main import app
from app.models.operations import Store
from test_operations import decide
from app.models.external_ops import ExternalOp
from app.models.inventory import Approval, Mapping, StockOp, Warehouse
from app.models.sku import Sku
from app.routers.inventory import sources
from app.scope import scope, scoped
from app.services.inventory import Sources, merge
from app.workers.inventory import WorkerSettings
from integrations.inventory.base import PlatformStock, WarehouseStock
from integrations.inventory.fake import FakeInventoryMCP, FakeWarehouseMCP

URL = "/api/v1/inventory"


def execute(client, path, **kwargs):
    proposal = client.post(path, **kwargs)
    return decide(client, proposal) if proposal.status_code == 202 else proposal


def test_formula_and_schedule():
    assert merge(1, 100, 0, 5) == (3, -2, 0)
    assert merge(80, 20, 14, 3) == (6, 20, 20)
    assert merge(12, 40, 4, 6) == (3, 9, 9)
    assert [job.minute for job in WorkerSettings.cron_jobs] == [set(range(0, 60, i)) for i in (10, 5)]


@pytest.fixture
def stock(context):  # noqa: F811
    client, db = context
    login(client)
    a = Warehouse(**scope(), code="A", kind="platform")
    b = Warehouse(**scope(), code="B", kind="wms")
    sku = Sku(**scope(), sku_code=uuid4().hex, name="库存")
    db.add_all([a, b, sku, Store(**scope(), name="test", site="MLB", currency="BRL")])
    db.flush()
    db.add(
        Mapping(
            **scope(),
            sku_id=sku.id,
            platform_id=a.id,
            warehouse_id=b.id,
            item="MLB",
            variant="V",
            wms_sku="X",
            coverage_days=3,
        )
    )
    db.commit()
    listing = PlatformStock(
        depot="A",
        item="MLB",
        variant="V",
        quantity=30,
        capacity=80,
        sales_7d=14,
        active=True,
        manual=True,
        revision="r1",
    )
    balance = WarehouseStock(depot="B", wms_sku="X", available=20, transit=100)
    inputs = Sources(FakeInventoryMCP([listing]), FakeWarehouseMCP([balance]))
    app.dependency_overrides[sources] = lambda: inputs
    try:
        for src in ("platform", "wms"):
            assert execute(client, URL + "/sync/" + src).status_code == 200
        yield client, db, inputs
    finally:
        app.dependency_overrides.pop(sources)


def test_manual_and_idempotency(stock):
    client, db, inputs = stock
    row = client.get(URL).json()["rows"][0]
    assert row["target"] == 14 and row["transit"] == 100
    assert row["issues"] == ["疑似超卖", "人工改动待确认"]
    path = f"{URL}/targets/{row['target_id']}/approve"
    assert client.post(path, json={}).status_code == 409
    proposal = client.post(path, json={"manual_confirmed": True}, headers={"X-Owner-Approve": "false"})
    assert proposal.status_code == 202
    assert inputs.platform.calls == []
    assert decide(client, proposal).status_code == 200
    assert decide(client, proposal).status_code == 409
    assert inputs.platform.calls == [db.scalar(scoped(StockOp)).key]
    assert db.scalar(scoped(Approval)).manual_confirmed
    assert execute(client, URL + "/sync/platform").status_code == 200
    assert client.get(URL).json()["rows"][0]["quantity"] == 14
    assert execute(client, path, json={"manual_confirmed": True}).status_code == 409


def test_dead_letter(stock):
    client, db, inputs = stock
    inputs.platform.failures = ["TIMEOUT"] * 4
    target = client.get(URL).json()["rows"][0]["target_id"]
    response = execute(client, f"{URL}/targets/{target}/approve", json={"manual_confirmed": True})
    assert response.status_code == 502
    assert client.get("/api/v1/ops/approvals").json()[0]["execution_error"] == "库存推送失败，已进入死信"
    assert client.get("/api/v1/ops/audit").json()[0]["changes"]["execution_error"]
    assert len(inputs.platform.calls) == 4 and len(set(inputs.platform.calls)) == 1
    op = db.scalar(scoped(StockOp))
    assert op.trace_id == response.json()["trace_id"]
    assert db.scalar(scoped(ExternalOp).filter_by(idempotency_key=op.key)).attempts == 4
    dashboard = client.get(URL).json()
    assert dashboard["dead"][0]["trace_id"] == op.trace_id
    assert "连续失败3次" in dashboard["rows"][0]["issues"]


def test_missing_and_changed(stock):
    client, db, inputs = stock
    target = client.get(URL).json()["rows"][0]["target_id"]
    inputs.platform.rows = []
    assert (
        execute(client, f"{URL}/targets/{target}/approve", json={"manual_confirmed": True}).status_code
        == 409
    )
    assert not inputs.platform.applied
    execute(client, URL + "/sync/platform")
    assert "链接失效" in client.get(URL).json()["rows"][0]["issues"]
    inputs.wms.rows = [inputs.wms.rows[0].model_copy(update={"wms_sku": "unknown"})]
    execute(client, URL + "/sync/wms")
    rows = client.get(URL).json()["rows"]
    assert all("未映射" in r["issues"] and not r["target_id"] for r in rows)
    inputs.wms = None
    for _ in range(3):
        assert execute(client, URL + "/sync/wms").status_code == 503
    assert client.get(URL).json()["sources"]["wms"]["failures"] == 3


def test_unverified_and_expired(stock):
    from app.models.inventory import Sync

    client, db, inputs = stock
    target = client.get(URL).json()["rows"][0]["target_id"]
    path = f"{URL}/targets/{target}/approve"
    inputs.platform.write = Mock(return_value=99)
    assert execute(client, path, json={"manual_confirmed": True}).status_code == 502
    assert "推送未生效" in client.get(URL).json()["rows"][0]["issues"]
    db.scalar(scoped(Sync).filter_by(source="wms")).created_at = datetime.now(timezone.utc) - timedelta(
        minutes=6
    )
    db.commit()
    assert execute(client, path, json={"manual_confirmed": True}).status_code == 409
    assert inputs.platform.write.call_count == 1


def test_retry_recovers_with_single_approval(stock):
    client, db, inputs = stock
    inputs.platform.failures = ["TIMEOUT"] * 3
    target = client.get(URL).json()["rows"][0]["target_id"]
    result = execute(client, f"{URL}/targets/{target}/approve", json={"manual_confirmed": True})
    assert result.json()["status"] == "approved"
    assert len(inputs.platform.calls) == 4
    assert len(inputs.platform.applied) == 1
    assert len(db.scalars(scoped(Approval)).all()) == 1


def test_duplicate_snapshot_fails_closed(stock):
    client, db, inputs = stock
    inputs.wms.rows *= 2
    result = execute(client, URL + "/sync/wms")
    assert result.status_code == 503
    view = client.get(URL).json()
    assert view["stale"]
    assert view["sources"]["wms"]["error"] == "DUPLICATE_STOCK"
    assert not any(row["target_id"] for row in view["rows"])
    assert not inputs.platform.calls


def test_readback_detects_ineffective_push(stock):
    client, db, inputs = stock
    target = client.get(URL).json()["rows"][0]["target_id"]
    before = inputs.platform.rows[0]
    path = f"{URL}/targets/{target}/approve"
    assert execute(client, path, json={"manual_confirmed": True}).status_code == 200
    inputs.platform.rows = [before.model_copy(update={"manual": False, "revision": "r2"})]
    execute(client, URL + "/sync/platform")
    assert "推送未生效" in client.get(URL).json()["rows"][0]["issues"]
