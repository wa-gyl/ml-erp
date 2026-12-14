import re
from uuid import uuid4

from app.agents.ncm import CATALOG, FakeNcmProvider
from app.models.ncm import Audit, History, InvoiceQueue, NcmApproval
from app.models.sku import Sku
from app.scope import scope, scoped
from test_m1 import context, login


def test_catalog():
    assert len(CATALOG) == 200
    for key, name in CATALOG.items():
        assert re.fullmatch("[0-9]{8}", key)
        candidates = FakeNcmProvider().suggest(Sku(name=name))["candidates"]
        assert len(candidates) <= 3 and all(c["ncm"] in CATALOG for c in candidates)
    assert not FakeNcmProvider().suggest(Sku(name="未知商品"))["candidates"]


def test_approval(context):
    client, db = context
    sku = Sku(**scope(), sku_code=uuid4().hex, name="无线耳机")
    db.add(sku)
    db.commit()
    url = f"/api/v1/skus/{sku.id}"
    assert client.post(url + "/suggest-ncm").status_code == 401
    login(client)
    assert client.post(url + "/invoice-queue").json()["code"] == "NCM_REQUIRED"
    assert not db.scalar(scoped(InvoiceQueue))
    data = client.post(url + "/suggest-ncm").json()
    assert set(data) == {"sku_id", "candidates", "missing", "needs_review"}
    assert len(data["candidates"]) == 3 and data["missing"] and data["needs_review"]
    assert client.get("/api/v1/tax/pending").json()[0]["missing"] == data["missing"]
    first, second, _ = data["candidates"]
    choice = {"ncm": second["ncm"]}
    assert client.post(url + "/ncm", json=choice, headers={"X-Owner-Approve":"false"}).status_code == 403
    for bad in ["123", "99999999", "01012100"]:
        assert client.post(url + "/ncm", json={"ncm": bad}).status_code == 422
    assert not db.scalar(scoped(History)) and sku.ncm is None
    assert client.post(url + "/ncm", json=choice).status_code == 200
    assert client.post(url + "/ncm", json=choice).status_code == 409
    history = db.scalar(scoped(History))
    assert history.actor == "owner" and history.accepted_ncm == sku.ncm == second["ncm"]
    assert history.suggested_ncm == first["ncm"]
    assert db.scalar(scoped(Audit)).approval_id == db.scalar(scoped(NcmApproval)).id == history.approval_id
    assert not client.get("/api/v1/tax/pending").json()
    assert client.post(url + "/invoice-queue").status_code == 200


def test_batch(context):
    client, db = context
    login(client)
    items = [Sku(**scope(), sku_code=uuid4().hex, name="保温杯") for _ in range(50)]
    db.add_all(items)
    db.commit()
    ids = [row.id for row in items]
    for group in [ids[:19], ids + [999], ids[:19]+ids[:1], ids[:20], ids]:
        response = client.post("/api/v1/tax/batch", json={"sku_ids": group})
        assert response.status_code == (202 if len(set(group)) == len(group) in (20, 50) else 422)
    db.expire_all()
    assert all(r["candidates"] for r in client.get("/api/v1/tax/pending").json())
    url = f"/api/v1/skus/{ids[0]}"
    assert client.post(url + "/reject-ncm").json()["status"] == "missing"
    assert client.post(url + "/ncm", json={"ncm": "96170010"}).status_code == 409
    assert not db.scalar(scoped(History))
