from datetime import datetime
from pathlib import Path
from uuid import uuid4

import pytest

from app.models.operations import Audit, Campaign, Insight
from app.scope import scoped
from app.seed import seed
from app.services.insights import BRT, advertising
from test_m1 import context, login

ROOT = "/api/v1/ops"


@pytest.fixture
def demo(context, tmp_path):
    client, db = context
    login(client)
    directory = Path("/app/demo")
    if not directory.exists():
        directory = Path(__file__).resolve().parents[2] / "web" / "mocks"
    # The legacy SKU code is unique even across isolated test scopes.
    prefix = uuid4().hex
    for name in ("products", "orders", "stock", "ads", "mapping", "support"):
        path = directory / (name + ".json")
        (tmp_path / path.name).write_text(path.read_text().replace("HL-", prefix + "HL-"))
    assert seed(db, tmp_path)
    db.flush()
    assert not seed(db, tmp_path)
    return client, db


def test_seed_scope_and_approval(demo, monkeypatch):
    client, db = demo
    assert client.get(ROOT + "/stores").json()[0]["name"] == "HLSBRASIL"
    assert len(client.get("/api/v1/skus").json()) == 9
    for path, count in [("campaigns", 8), ("daily?days=60", 480), ("daily?days=7", 56),
                        ("warehouses", 3), ("inventory", 10), ("orders", 28), ("tickets", 6)]:
        result = client.get(f"{ROOT}/{path}")
        assert result.status_code == 200 and len(result.json()) == count
    assert client.get(ROOT + "/advisor").json() == {"status": "未接入"}
    key = db.scalar(scoped(Campaign)).id
    url = f"{ROOT}/campaigns/{key}"
    assert client.patch(url, json={"paused": True, "tenant_id": 1}).status_code == 422
    assert client.patch(url, json={"paused": True}, headers={"X-Owner-Approve": "false"}).status_code == 403
    monkeypatch.setattr("app.scope.current_tenant", lambda: 99887766)
    assert client.get(ROOT + "/orders").json() == []
    assert client.get(ROOT + "/insights").json() == []
    assert client.patch(url, json={"paused": True}).status_code == 409
    client.headers.clear()
    assert client.get(ROOT + "/insights").status_code == 401


def test_pause_metrics_and_snapshots(demo):
    client, db = demo
    campaigns = client.get(ROOT + "/campaigns").json()
    lamp = next(c for c in campaigns if c["paused"])
    url = f"{ROOT}/campaigns/{lamp['id']}"

    def stored():
        return [x.snapshot for x in db.scalars(scoped(Insight)) if x.snapshot["object"] == lamp["name"]]

    assert not stored()
    assert client.patch(url, json={"paused": False}).json()["paused"] is False
    assert stored()
    assert client.patch(url, json={"paused": True}).status_code == 200
    assert not stored()
    assert client.patch(url, json={"paused": False}).status_code == 200
    today = datetime.now(BRT).date()
    daily = f"{url}/daily/{today}"
    facts = dict(impressions=10000, clicks=50, spend="20.00", orders=1, sales="100.00",
                 total="110.00", budget="30.00", visits=100, units=1, organic=1)
    assert client.put(daily, json={**facts, "clicks": 10001}).status_code == 422
    assert client.put(daily, json=facts).json()["spend"] == "20.00"
    rows = client.get(ROOT + "/insights?days=1&object_type=活动").json()
    assert [r["priority"] for r in rows] == sorted([r["priority"] for r in rows], reverse=True)
    matched = [r for r in rows if r["object"] == lamp["name"]]
    assert [r["reasonCode"] for r in matched] == ["ACOS_OVER_TARGET", "HIGH_IMP_LOW_CTR", "BUDGET_UNUSED"]
    assert matched[0]["evidence"][0] == {"field": "ACOS (%)", "value": 20, "benchmark": 15}
    assert matched[0]["priority"] == 500
    assert client.get(ROOT + "/audit").json()[0]["changes"]["after"]["sales"] == "100.00"


def test_inventory_order_ticket_events(demo):
    client, db = demo
    pos = client.get(ROOT + "/inventory").json()[0]
    url = f"{ROOT}/inventory/{pos['id']}"
    assert client.put(url, json={"available": -1, "transit": 10}).status_code == 422
    for n, code in [(0, "OUT_OF_STOCK"), (1, "LOW_STOCK")]:
        assert client.put(url, json={"available": n, "transit": 100}).status_code == 200
        assert any(x.snapshot["reasonCode"] == code and "HL-AU-001" in x.snapshot["object"]
                   for x in db.scalars(scoped(Insight)))
    order = client.get(ROOT + "/orders?queue=1").json()[0]
    path = f"{ROOT}/orders/{order['id']}"
    assert client.patch(path + "/hold", json={"hold": True}).json()["queue"] == 6
    assert client.patch(path + "/hold", json={"hold": True}).status_code == 409
    assert client.patch(path + "/hold", json={"hold": False}).json()["queue"] == 1
    assert len(client.get(path + "/steps").json()) == 3
    ticket = client.get(ROOT + "/tickets").json()[0]
    assert client.patch(f"{ROOT}/tickets/{ticket['id']}", json={"state": "已完成"}).status_code == 200
    assert db.scalar(scoped(Audit).order_by(Audit.id.desc())).action == "ticket.state"
    rows = client.get(ROOT + "/insights?object_type=订单").json()
    assert {r["reasonCode"] for r in rows} >= {"BUFFERING_BLOCKED", "PUSH_FAILED", "ORDER_EXPIRING_OR_OVERDUE"}
    assert [r["priority"] for r in rows] == sorted([r["priority"] for r in rows], reverse=True)


def test_ad_boundaries():
    assert not list(advertising("a", 1500, 10000, 1, 10000, 100, 1500))
    result = list(advertising("a", 100, 0, 0, 10000, 20, 101))
    assert [r.reasonCode for r in result] == ["SPEND_NO_ORDER", "HIGH_IMP_LOW_CTR",
                                              "CLICK_NO_CONVERT", "BUDGET_UNUSED"]
    assert result[0].suggestedAction[0].action == "暂停"
    assert result[2].suggestedAction[0].action == "改售价"


def test_rebuild_failure_rolls_back(demo, monkeypatch):
    client, db = demo
    db.commit()
    key = db.scalar(scoped(Campaign).filter_by(paused=False)).id
    before = [r.id for r in db.scalars(scoped(Audit))]

    def fail_after_flush(db):
        db.flush()
        raise RuntimeError("injected fault")

    monkeypatch.setattr("app.routers.operations.refresh", fail_after_flush)
    response = client.patch(f"{ROOT}/campaigns/{key}", json={"paused": True})
    assert response.status_code == 500
    db.rollback()
    assert db.scalar(scoped(Campaign).filter_by(id=key)).paused is False
    assert [r.id for r in db.scalars(scoped(Audit))] == before
