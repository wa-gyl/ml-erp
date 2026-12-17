from uuid import uuid4

from cryptography.fernet import Fernet
from app.config import settings
from app.models.integration import IntegrationSetting
from app.models.operations import Audit, Position, Step
from app.models.orders import Order
from app.models.sku import Sku
from app.scope import scope, scoped
from test_m1 import context
from test_operations import ROOT, apply, decide, demo

URL = ROOT + "/shipping"


def send(client, rows, action, **options):
    return client.post(URL, json={"ids": [o.id for o in rows], "action": action,
                                  "request_id": str(uuid4()), **options})


def prepare(db, queue):
    rows = db.scalars(scoped(Order).filter_by(queue=queue).order_by(Order.id)).all()
    for o in rows:
        p = db.scalar(scoped(Position).filter_by(sku_id=o.sku_id, warehouse_id=o.warehouse_id))
        p.mapped, p.available = True, 100
        o.address_missing = False
    db.commit()
    return rows


def test_shipping_approval_scope_duplicates_and_rollback(demo, monkeypatch):
    client, db = demo
    rows = prepare(db, 2)
    pair = [r for r in rows if r.warehouse_id == rows[0].warehouse_id][:2]
    assert len(pair) == 2
    assert send(client, rows, "生成波次").status_code == 409
    assert send(client, pair*2, "生成波次").status_code == 422
    key = str(uuid4())
    proposal = send(client, pair, "生成波次", request_id=key)
    assert proposal.status_code == 202, proposal.text
    assert send(client, pair[1:], "同步订单").status_code == 409
    assert all("wave" not in o.shipping_work for o in pair)
    with monkeypatch.context() as patch:
        patch.setattr("app.scope.STORE_ID", scope()["store_id"]+1)
        assert decide(client, proposal).status_code in (404, 409)
    def fail(session):
        session.flush()
        raise RuntimeError("rollback")
    with monkeypatch.context() as patch:
        patch.setattr("app.routers.operations.refresh", fail)
        assert decide(client, proposal).status_code == 500
    db.rollback()
    assert all("wave" not in o.shipping_work for o in pair)
    assert not db.scalar(scoped(Step).filter_by(action="生成波次"))
    apply(client, proposal)
    assert decide(client, proposal).status_code == 409
    assert send(client, pair, "生成波次", request_id=key).status_code == 409
    assert send(client, pair, "发货").status_code == 409
    for action in ["拣货", "分拣", "组包", "发货"]:
        apply(client, send(client, pair, action))
    assert all(o.queue == 4 for o in pair)
    assert db.scalar(scoped(Audit).order_by(Audit.id.desc())).changes["status"] == "approved"
    del client.headers["Authorization"]
    assert send(client, pair, "同步订单").status_code == 401


def test_local_invoice_and_print(demo, monkeypatch):
    client, db = demo
    key = Fernet.generate_key()
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", key.decode())
    blocked, o = prepare(db, 1)[:2]
    assert send(client, [blocked], "开票").status_code == 409
    assert send(client, [o], "开票").status_code == 409
    for name in ["invoice", "ml"]:
        db.add(IntegrationSetting(**scope(), key=name, status="authorized", last_actor="owner",
                                  payload_encrypted=Fernet(key).encrypt(b"{}")))
    sku = db.get(Sku, o.sku_id)
    sku.ncm = None
    db.commit()
    assert "NCM" in send(client, [o], "开票").text
    sku.ncm = "85183000"
    db.commit()
    assert send(client, [o], "完成上传").status_code == 409
    for action, state in [("开票", "开票中"), ("模拟开票失败", "开票失败"), ("开票", "开票中"),
                          ("开始上传", "上传中"), ("模拟上传失败", "上传失败"),
                          ("开始上传", "上传中"), ("完成上传", "已开票")]:
        apply(client, send(client, [o], action))
        assert o.invoice_status == state
    apply(client, send(client, [o], "模拟打印失败"))
    assert o.label_status == "失败" and o.queue == 3
    apply(client, send(client, [o], "自动打单", template="A4"))
    assert o.label_status == "已打印" and o.queue == 2
    assert o.shipping_work["prints"] == 2 and o.shipping_work["template"] == "A4"


def test_print_rechecks_authorization_and_snapshot(demo, monkeypatch):
    client, db = demo
    key = Fernet.generate_key()
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", key.decode())
    order = prepare(db, 3)[0]
    setting = IntegrationSetting(**scope(), key="ml", status="authorized", last_actor="owner",
                                 payload_encrypted=Fernet(key).encrypt(b"{}"))
    db.add(setting)
    db.commit()
    pending = send(client, [order], "打印")
    setting.status = "error"
    db.commit()
    assert decide(client, pending).status_code == 409
    setting.status = "authorized"
    order.qty += 1
    db.commit()
    assert "原值已变化" in decide(client, pending).text
    assert order.queue == 3 and "prints" not in order.shipping_work
    assert decide(client, pending, False).status_code == 200
