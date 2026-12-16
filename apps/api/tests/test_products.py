from decimal import Decimal
from uuid import uuid4

import pytest

from app.agents.ncm import CATALOG
from app.models.operations import Audit, OperationApproval, Position, Store
from app.models.sku import Sku
from app.scope import scope, scoped
from test_m1 import context  # noqa: F401
from test_operations import ROOT, apply, decide, demo  # noqa: F401

PAIRS = ROOT + "/mappings"
TAX = "/api/v1/tax/pending"
PRODUCTS = ROOT + "/products"


def body(**kwargs):
    return {"request_id": str(uuid4()), **kwargs}


def first_open(client):
    return next(x for x in client.get(PAIRS).json() if x["state"] == "未映射" and x["item"])


def test_pair_conflict_and_reapproval(demo):
    client, db = demo
    rows = client.get(PAIRS).json()
    assert len(rows) == 9 and sum(x["state"] == "冲突" for x in rows) == 2
    row = first_open(client)
    url = PAIRS + "/" + str(row["id"])
    assert client.put(url, json=body(unit=rows[0]["source"])).status_code == 409
    data = body(unit=row["source"])
    pending = client.put(url, json=data)
    assert not db.get(Position, row["id"]).mapped
    assert client.put(url, json=body(unit=row["source"])).status_code == 409
    apply(client, pending)
    assert client.put(url, json=data).status_code == 409
    assert decide(client, pending).status_code == 409
    db.expire_all()
    assert db.get(Position, row["id"]).mapped
    assert next(x for x in client.get(PAIRS).json() if x["id"] == row["id"])["unit"] == row["source"]
    apply(client, client.put(url, json=body(unit=None)))
    assert not db.get(Position, row["id"]).mapped
    apply(client, client.put(url, json=body(unit=row["source"])))
    assert db.get(Position, row["id"]).mapped


def test_pair_invalidates_push(demo):
    client, db = demo
    stock = "/api/v1/inventory"
    for source in ("platform", "wms"):
        apply(client, client.post(stock + "/sync/" + source))
    snapshot = next(r for r in client.get(stock).json()["rows"] if r["target_id"])
    row = next(r for r in client.get(PAIRS).json() if r["sku"] == snapshot["sku"])
    path = PAIRS + "/" + str(row["id"])
    push = client.post(stock + "/targets/" + str(snapshot["target_id"]) + "/approve", json={})
    apply(client, client.put(path, json=body(unit=None)))
    assert decide(client, push).status_code == 409
    apply(client, client.put(path, json=body(unit=row["source"])))
    assert decide(client, push).status_code == 409
    again = next(r for r in client.get(stock).json()["rows"] if r["sku"] == row["sku"])
    assert not again["target_id"] and "配对已变更" in again["issues"][0]


def test_catalog_only_human_confirmation(demo):
    client, db = demo
    rows = client.get(TAX).json()
    assert len(CATALOG) == 200 and len(rows) == 9
    for row in rows:
        assert row["needs_review"] and len(row["candidates"]) <= 3
        for candidate in row["candidates"]:
            assert CATALOG[candidate["ncm"]] == candidate["desc"]
    sku = rows[0]["sku_id"]
    path = f"/api/v1/skus/{sku}/"
    candidates = client.post(path + "suggest-ncm").json()["candidates"]
    assert candidates == rows[0]["candidates"]
    for code in ("123", "00000000", rows[1]["candidates"][0]["ncm"]):
        assert client.post(path+"ncm", json=body(ncm=code)).status_code == 422
    selected = candidates[1]["ncm"]
    data = body(ncm=selected)
    pending = client.post(path+"ncm", json=data, headers={"X-Owner-Approve":"true"})
    assert not db.get(Sku, sku).ncm
    assert client.post(path+"ncm", json=body(ncm=selected)).status_code == 409
    assert decide(client, pending, False).is_success
    assert not db.get(Sku, sku).ncm
    assert client.post(path+"ncm", json=data).status_code == 409
    apply(client, client.post(path+"ncm", json=body(ncm=None)))
    assert client.get(TAX).json()[0]["status"] == "需补参数"
    approved = client.post(path+"ncm", json=body(ncm=selected))
    apply(client, approved)
    assert decide(client, approved).status_code == 409
    db.expire_all()
    assert db.get(Sku, sku).ncm == selected
    assert len(client.get(TAX).json()) == 8
    assert client.get(ROOT + "/audit").json()[0]["changes"]["after"]["ncm"] == selected


def test_rename_unknown_and_stale_ncm(demo):
    client, db = demo
    first = client.get(TAX).json()[0]
    sku = first["sku_id"]
    path = f"/api/v1/skus/{sku}/ncm"
    p = client.post(path, json=body(ncm=first["candidates"][0]["ncm"]))
    change = body(name="无目录匹配的样本")
    url = PRODUCTS + "/" + str(sku)
    apply(client, client.patch(url, json=change))
    assert client.patch(url, json=change).status_code == 409
    assert decide(client, p).status_code in (409, 422)
    assert not db.get(Sku, sku).ncm
    assert client.get(TAX).json()[0]["candidates"] == []
    assert client.get(PRODUCTS, params={"search":change["name"]}).json()["count"] == 1


def test_filtered_summary(demo):
    client, db = demo
    for params in ({}, {"minimum":1}, {"search":"HL-AU"}, {"maximum":0}):
        data = client.get(PRODUCTS, params=params).json()
        rows = data["rows"]
        facts = [r for r in rows if "qty" in r]
        current = data["current"]
        assert len(rows) == data["count"] and len(facts) == current["covered"]
        if facts:
            assert sum(x["qty"] for x in facts) == current["qty"]
            assert sum(Decimal(x["sales"]) for x in facts) == Decimal(current["sales"])
            assert sum(x["visits"] for x in facts) == current["visits"]
            assert sum(data["bands"].values()) == sum(bool(x["price"]) for x in facts)
    assert client.get(PRODUCTS+"?minimum=5&maximum=2").status_code == 422


def test_owner_and_store_boundary(demo, monkeypatch):
    client, db = demo
    sku = client.get(TAX).json()[0]
    pair = first_open(client)
    calls = [("PATCH", PRODUCTS+"/"+str(sku["sku_id"]), body(name="更新标题")),
             ("PUT", PAIRS+"/"+str(pair["id"]), body(unit=pair["source"])),
             ("POST", f'/api/v1/skus/{sku["sku_id"]}/ncm', body(ncm=sku["candidates"][0]["ncm"]))]
    client.headers.clear()
    for path in (PAIRS, TAX, PRODUCTS):
        assert client.get(path).status_code == 401
    for method, path, data in calls:
        assert client.request(method, path, json=data, headers={"X-Owner-Approve":"true"}).status_code == 401
    assert client.post("/api/v1/settings/session", json=dict(username="owner", password="test-only-password")).is_success
    for method, path, data in calls:
        assert client.request(method, path, json={**data,"tenant_id":1}).status_code == 422
        assert client.request(method, path, json={**data,"store_id":1}).status_code == 422
        assert client.request(method, path, json=data, headers={"Authorization":"Bearer invalid"}).status_code == 401
    pending = [client.request(method, path, json=data) for method,path,data in calls]
    monkeypatch.setattr("app.scope.STORE_ID", scope()["store_id"] + 1)
    db.add(Store(**scope(), name="other", site="MLB", currency="BRL"))
    db.commit()
    assert not client.get(PAIRS).json() and not client.get(TAX).json()
    assert not client.get(PRODUCTS).json()["rows"]
    for method, path, data in calls:
        assert client.request(method, path, json=data).status_code == 404
    for p in pending:
        assert decide(client,p).status_code == 404


@pytest.mark.parametrize("kind", ["ncm","pair","rename"])
def test_rollback(demo, monkeypatch, kind):
    client, db = demo
    sku = client.get(TAX).json()[0]
    pair = first_open(client)
    if kind == "ncm":
        pending = client.post(f'/api/v1/skus/{sku["sku_id"]}/ncm',json=body(ncm=sku["candidates"][0]["ncm"]))
    elif kind == "pair":
        pending = client.put(PAIRS+"/"+str(pair["id"]),json=body(unit=pair["source"]))
    else:
        pending = client.patch(PRODUCTS+"/"+str(sku["sku_id"]),json=body(name="待回滚"))
    def fail(session):
        session.flush()
        raise RuntimeError("rollback")
    monkeypatch.setattr("app.routers.operations.refresh", fail)
    result = decide(client,pending)
    assert result.status_code == 500 and result.json()["trace_id"] == result.headers["x-trace-id"]
    db.rollback()
    assert not db.get(Sku,sku["sku_id"]).ncm and db.get(Sku,sku["sku_id"]).name == sku["title"]
    assert not db.get(Position,pair["id"]).mapped
    assert db.get(OperationApproval,pending.json()["id"]).status == "pending"
    assert db.scalar(scoped(Audit).order_by(Audit.id.desc())).changes["status"] == "pending"


def test_missing_or_duplicate_facts_never_become_zero_or_double_counted(demo):
    from app.models.operations import Campaign, Daily

    client, db = demo
    result = client.get(PRODUCTS).json()
    assert result["count"] == 9 and result["current"]["covered"] == 8
    unknown = next(x for x in result["rows"] if "qty" not in x)
    filtered = client.get(PRODUCTS, params={"search": unknown["sku"]}).json()
    assert filtered["current"]["qty"] is None and filtered["current"]["sales"] is None
    first = next(r for r in result["rows"] if "qty" in r)
    old = db.scalar(scoped(Campaign).filter_by(sku_id=first["id"]))
    extra = Campaign(**scope(), sku_id=first["id"], name="第二条活动", paused=False, budget=1, bid=1, targeting={})
    db.add(extra)
    db.flush()
    original = db.scalar(scoped(Daily).filter_by(campaign_id=old.id).order_by(Daily.date.desc()))
    db.add(Daily(**scope(), campaign_id=extra.id, date=original.date, impressions=1, clicks=1, orders=1,
                 units=1, organic=1, visits=1, spend=1, sales=2, total=4, budget=1))
    db.commit()
    filtered = client.get(PRODUCTS, params={"search": first["sku"]}).json()
    assert filtered["current"]["covered"] == 0 and filtered["current"]["sales"] is None
