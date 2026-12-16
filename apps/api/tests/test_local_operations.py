from decimal import Decimal
from time import time

import jwt

from app.config import settings

from app.models.operations import Audit, OperationApproval, Position
from app.scope import scoped
from test_m1 import context  # noqa: F401
from test_operations import ROOT, apply, decide, demo  # noqa: F401

SKUS = "/api/v1/skus"
STOCK = "/api/v1/inventory"


def test_session_bearer_and_scope(demo, monkeypatch):
    client, db = demo
    paths = [SKUS + "/catalog", STOCK, ROOT + "/stock-room", ROOT + "/tickets"]
    ticket = client.get(paths[-1]).json()[0]
    client.headers.clear()
    for path in paths:
        assert client.get(path).status_code == 401
    assert client.post(STOCK + "/sync/wms", headers={"X-Owner-Approve": "true"}).status_code == 401
    assert client.post("/api/v1/settings/session", json={"username": "owner", "password": "test-only-password"}).is_success
    token = jwt.encode({"sub": "visitor", "iat": int(time()), "exp": int(time()) + 60},
                       settings.JWT_SECRET, algorithm="HS256")
    for path in paths:
        assert client.get(path).is_success
        assert client.get(path, headers={"Authorization": "Bearer " + token}).status_code == 401
        for invalid in ("Bearer expired", "Basic invalid"):
            assert client.get(path, headers={"Authorization": invalid}).status_code == 401
    url = paths[-1] + "/" + str(ticket["id"])
    body = dict(state="处理中", note="内部备注")
    for extra in ("tenant_id", "store_id", "actor", "approved"):
        assert client.patch(url, json={**body, extra: 1}).status_code == 422
    proposal = client.patch(url, json=body)
    assert proposal.status_code == 202
    monkeypatch.setattr("app.scope.current_tenant", lambda: 99887766)
    assert client.get(paths[0]).json() == []
    assert client.get(paths[2]).json()["rows"] == []
    assert client.get(paths[3]).json() == []
    assert decide(client, proposal).status_code == 409


def test_cost_preview_approval_and_repeat(demo):
    client, db = demo
    product = client.get(SKUS + "/catalog").json()[0]
    url = SKUS + "/" + str(product["id"])
    assert Decimal(str(product["quote"]["price_brl"])) == Decimal("71.05")
    cost = {**product["cost"], "weight_kg": "0.35"}
    trial = client.post(url + "/preview", json=dict(cost=cost, target={}))
    assert Decimal(str(trial.json()["price_brl"])) == Decimal("71.23")
    proposal = client.post(url + "/costs", json=cost)
    assert client.post(url + "/costs", json=cost).status_code == 409
    assert client.post(url + "/quote", json={}).json()["price_brl"] == "71.05"
    apply(client, proposal)
    assert decide(client, proposal).status_code == 409
    assert client.post(url + "/costs", json=cost).status_code == 409
    assert len(client.get(url + "/costs").json()) == 2
    assert client.post(url + "/quote", json={}).json()["price_brl"] == "71.23"
    changes = client.get(ROOT + "/audit").json()[0]["changes"]
    assert changes["before"] == proposal.json()["before"] and changes["after"] == cost


def test_count_rollback_stale_and_ledger(demo, monkeypatch):
    client, db = demo
    room = ROOT + "/stock-room"
    row = client.get(room).json()["rows"][0]
    url = ROOT + "/inventory/" + str(row["id"])
    data = dict(available=1, transit=2)
    proposal = client.put(url, json=data)
    assert client.get(room).json()["ledger"] == []
    assert client.put(url, json=data).status_code == 409
    def fail(session):
        session.flush()
        raise RuntimeError("rollback")
    with monkeypatch.context() as patch:
        patch.setattr("app.routers.operations.refresh", fail)
        error = decide(client, proposal)
        assert error.status_code == 500 and error.json()["trace_id"] == error.headers["x-trace-id"]
    db.rollback()
    assert db.get(OperationApproval, proposal.json()["id"]).status == "pending"
    assert db.scalar(scoped(Audit).order_by(Audit.id.desc())).changes["status"] == "pending"
    assert client.get(room).json()["rows"][0] == row
    db.get(Position, row["id"]).available += 1
    db.commit()
    assert decide(client, proposal).status_code == 409
    assert decide(client, proposal, False).is_success
    apply(client, client.put(url, json=data))
    history = client.get(room).json()["ledger"]
    assert len(history) == 1 and history[0]["delta"] == -row["available"]
    assert client.put(url, json=data).status_code == 409


def test_ticket_rejection_and_persistence(demo):
    client, db = demo
    path = ROOT + "/tickets"
    ticket = client.get(path).json()[0]
    url = path + "/" + str(ticket["id"])
    change = dict(state="处理中", note="已查验照片")
    pending = client.patch(url, json=change)
    assert decide(client, pending, False).is_success
    assert decide(client, pending).status_code == 409
    assert client.get(path).json()[0] == ticket
    apply(client, client.patch(url, json=change))
    db.expire_all()
    assert client.get(path).json()[0] == {**ticket, **change}
    assert client.patch(url, json=change).status_code == 409


def test_double_source_requires_decision_and_persists(demo):
    client, db = demo
    for source in ("platform", "wms"):
        pending = client.post(STOCK + "/sync/" + source)
        assert not client.get(STOCK).json()["sources"][source]["time"]
        apply(client, pending)
        assert decide(client, pending).status_code == 409
    row = next(r for r in client.get(STOCK).json()["rows"] if r["target_id"])
    path = STOCK + f"/targets/{row['target_id']}/approve"
    pending = client.post(path, json={})
    assert client.post(path, json={}).status_code == 409
    apply(client, pending)
    assert client.post(path, json={}).status_code == 409
    apply(client, client.post(STOCK + "/sync/platform"))
    after = next(r for r in client.get(STOCK).json()["rows"] if r["sku"] == row["sku"])
    assert after["quantity"] == row["target"] and not after["target_id"]
