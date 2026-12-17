from time import time
from uuid import uuid4

import jwt
import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.models.operations import Audit, LedgerEntry, OperationApproval
from app.models.integration import IntegrationSetting, IntegrationCheckLog
from app.scope import scoped
from test_integration import proposal, url
from test_m1 import context, login  # noqa: F401
from test_operations import ROOT, apply, decide, demo  # noqa: F401

PATH = ROOT + "/ledger"


def entry(book="profit", **kwargs):
    row = dict(book=book, category="销售额", day="2026-11-02", amount="100.05",
               note="测试备注", request_id=str(uuid4()))
    if book == "purchase":
        row.update(number="PO-1", supplier="供货商", category="电子", sku_count=2, units=10)
    if book == "full":
        row.update(warehouse="SP", category="仓储费")
    return {**row, **kwargs}


@pytest.mark.parametrize("book", ["purchase", "full", "profit"])
def test_approved_history_and_idempotency(demo, book):
    client, db = demo
    data = entry(book)
    pending = client.post(PATH, json=data)
    assert client.get(PATH + "/" + book).json()["rows"] == []
    assert client.post(PATH, json=data).status_code == 409
    apply(client, pending)
    assert client.post(PATH, json=data).status_code == 409
    assert decide(client, pending).status_code == 409
    db.expire_all()
    result = client.get(PATH + "/" + book).json()["rows"]
    assert len(result) == 1
    for k in ("category", "day", "amount", "note"):
        assert result[0][k] == data[k]
    assert client.get(PATH + "/" + book + "?start=2026-11-03").json()["rows"] == []
    audit = client.get(ROOT + "/audit").json()
    assert [r["changes"]["status"] for r in audit[:2]] == ["approved", "pending"]
    assert audit[0]["actor"] == "owner" and audit[0]["changes"]["approval_id"] == result[0]["approval_id"]


def test_profit_exact_rounding_and_validation(demo):
    client, db = demo
    for bad in [dict(amount="0.001"), dict(amount="-1"), dict(category="仓储费"),
                dict(store_id=1), dict(tenant_id=1), dict(actor="owner"), dict(approved=True)]:
        r = client.post(PATH, json=entry(**bad))
        assert r.status_code == 422 and r.json()["trace_id"] == r.headers["x-trace-id"]
    apply(client, client.post(PATH, json=entry(category="退款", amount="1.01")))
    assert client.get(PATH + "/profit").json()["summary"]["净利率"] == "—"
    apply(client, client.post(PATH, json=entry(amount="3.00")))
    apply(client, client.post(PATH, json=entry("full")))
    assert client.get(PATH + "/profit").json()["summary"] == {
        "销售额": "3.00", "总成本及退款": "1.01", "净利润": "1.99", "净利率": "66.33%"}
    assert client.get(PATH + "/full?category=贴标费").json()["summary"]["合计"] == "0.00"
    assert client.get(PATH + "/profit?start=2026-12-02&end=2026-01-02").status_code == 422


def test_purchase_progress(demo):
    client, db = demo
    apply(client, client.post(PATH, json=entry("purchase")))
    assert client.post(PATH, json=entry("purchase")).status_code == 409
    path = PATH + "/purchase"
    key = client.get(path).json()["rows"][0]["id"]
    def update(state, n):
        return client.patch(f"{path}/{key}", json=dict(state=state, received=n, request_id=str(uuid4())))
    assert update("已到仓", 10).status_code == 409
    apply(client, update("已下单", 0))
    apply(client, update("在途", 4))
    assert update("在途", 1).status_code == 409
    assert update("已到仓", 8).status_code == 409
    assert client.get(path).json()["rows"][0]["progress"] == "40.00%"
    apply(client, update("已到仓", 10))
    assert client.get(path).json()["rows"][0]["progress"] == "100.00%"


def test_owner_change_and_isolation(demo, monkeypatch):
    client, db = demo
    pending = client.post(PATH, json=entry())
    client.headers.clear()
    for path in [PATH + "/profit", url]:
        assert client.get(path).status_code == 401
    assert client.post(PATH, json=entry(), headers={"X-Owner-Approve":"true"}).status_code == 401
    assert decide(client, pending).status_code == 401
    assert client.post("/api/v1/settings/session", json=dict(username="owner", password="test-only-password")).is_success
    assert client.get(PATH + "/full").is_success
    for sub, exp in [("guest", int(time()) + 60), ("owner", 2), ("owner", [])]:
        token = jwt.encode({"sub":sub, "iat":1, "exp":exp}, settings.JWT_SECRET, algorithm="HS256")
        client.headers["Authorization"] = "Bearer " + token
        assert decide(client, pending).status_code == 401
        assert client.get(url).status_code == 401
    client.headers.clear()
    monkeypatch.setattr(settings, "JWT_SECRET", uuid4().hex)
    assert decide(client, pending).status_code == 401
    login(client)
    assert db.get(OperationApproval, pending.json()["id"]).status == "pending"
    apply(client, pending)
    second = client.post(PATH, json=entry("purchase"))
    monkeypatch.setattr("app.scope.current_tenant", lambda: 9999999)
    assert client.get(PATH + "/profit").json()["rows"] == []
    assert decide(client, second).status_code == 409


@pytest.mark.parametrize("setting", [False, True])
def test_failure_rolls_back(demo, monkeypatch, setting):
    client, db = demo
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    pending = (proposal(client, url, dict(key="ml", app_id="1", client_secret="secret123"), "PUT")
               if setting else client.post(PATH, json=entry()))
    def fail(session):
        session.flush()
        raise RuntimeError("rollback")
    with monkeypatch.context() as patch:
        patch.setattr("app.routers.operations.refresh", fail)
        assert decide(client, pending).status_code == 500
    db.rollback()
    assert db.get(OperationApproval, pending.json()["id"]).status == "pending"
    for model in (LedgerEntry, IntegrationSetting, IntegrationCheckLog):
        assert not db.scalar(scoped(model))
    assert db.scalar(scoped(Audit).order_by(Audit.id.desc())).changes["status"] == "pending"
    assert decide(client, pending, False).status_code == 200
    assert decide(client, pending).status_code == 409


def test_store_boundary_and_disabled_owner(demo, monkeypatch):
    from app.models.operations import Store
    from app.scope import scope

    client, db = demo
    apply(client, client.post(PATH, json=entry("purchase")))
    purchase = client.get(PATH + "/purchase").json()["rows"][0]
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    pending = proposal(client, url, dict(key="ml", app_id="1024", client_secret="temporary"), "PUT")
    with monkeypatch.context() as changed:
        changed.setattr(settings, "OWNER_PASSWORD_HASH", "")
        response = decide(client, pending)
        assert response.status_code == 503 and response.json()["trace_id"]
    with monkeypatch.context() as changed:
        changed.setattr("app.scope.STORE_ID", scope()["store_id"] + 1)
        db.add(Store(**scope(), name="isolated", site="MLB", currency="BRL"))
        db.commit()
        assert client.get(PATH + "/purchase").json()["rows"] == []
        body = dict(state="已下单", received=0, request_id=str(uuid4()))
        assert client.patch(f"{PATH}/purchase/{purchase['id']}", json=body).status_code == 404
        assert decide(client, pending).status_code == 404
        assert not client.get(ROOT + "/audit").json()
    assert db.get(OperationApproval, pending.json()["id"]).status == "pending"
    assert not client.get(url).json()
    apply(client, pending)
    assert client.get(url).json()[0]["values"]["app_id"] == "1024"


def test_profit_view_compares_equal_periods_and_only_approved_entries(demo):
    client, _ = demo
    path = PATH + "/profit?start=2026-11-02&end=2026-11-03"
    assert client.get(path).json()["profit"] is None
    for day, category, amount in [("2026-10-30", "销售额", "900.00"), ("2026-10-31", "销售额", "10.00"),
                                  ("2026-11-02", "销售额", "20.07"), ("2026-11-02", "采购成本", "5.01"),
                                  ("2026-11-02", "头程", "0.02"), ("2026-11-03", "退款", "1.03")]:
        apply(client, client.post(PATH, json=entry(day=day, category=category, amount=amount)))
    assert client.post(PATH, json=entry(category="打包", amount="99")).status_code == 202
    data = client.get(path).json()
    view = data["profit"]
    assert view["current"] == data["summary"]
    assert view["current"]["净利润"] == "14.01"
    assert view["previous"]["销售额"] == "10.00"
    assert view["daily"]["2026-11-02"]["净利润"] == "15.04"
    assert view["daily"]["2026-11-03"]["净利率"] is None
    assert view["costs"] == {"采购与头程": "5.03", "履约配送": None, "平台与广告": None, "退款": "1.03"}
