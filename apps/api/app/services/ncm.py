from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.agents.ncm import CATALOG, FakeNcmProvider
from app.models.ncm import Audit, History, NcmApproval, Task
from app.models.sku import Sku
from app.scope import scope, scoped


class MissingNcm(HTTPException):
    code = "NCM_REQUIRED"

    def __init__(self):
        super().__init__(409, "缺少已确认的 NCM，不能进入开票队列")


def locked(db, sku_id):
    sku = db.scalar(scoped(Sku).filter_by(id=sku_id).with_for_update())
    if not sku:
        raise HTTPException(404, "SKU 不存在")
    return sku, db.scalar(scoped(Task).filter_by(sku_id=sku_id))


def schedule(db, sku_ids):
    for sku_id in sorted(sku_ids):
        sku, task = locked(db, sku_id)
        if sku.ncm:
            raise HTTPException(409, "已确认的 SKU 无需重复建议")
        if task is None:
            task = Task(**scope(), sku_id=sku_id)
            db.add(task)
        task.status, task.result = "queued", None
    db.commit()


def run_batch(bind, ids):
    with Session(bind, join_transaction_mode="create_savepoint") as db:
        for sku_id in sorted(ids):
            sku, task = locked(db, sku_id)
            if task and task.status == "queued":
                task.result = FakeNcmProvider().suggest(sku)
                task.status = "ready"
        db.commit()


def decide(db, sku_id, actor, ncm):
    sku, task = locked(db, sku_id)
    if not task or task.status != "ready":
        raise HTTPException(409, "请先获取待确认建议")
    info = dict(**scope(), sku_id=sku_id, actor=actor)
    if ncm is None:
        task.status = "missing"
        db.add(Audit(**info, action="ncm.reject"))
    else:
        options = [c["ncm"] for c in task.result["candidates"]]
        if ncm not in CATALOG or ncm not in options:
            raise HTTPException(422, "请选择当前目录候选")
        approval = NcmApproval(**info, ncm=ncm)
        db.add(approval)
        db.flush()
        db.add(History(**info, approval_id=approval.id, accepted_ncm=ncm, suggested_ncm=options[0]))
        db.add(Audit(**info, approval_id=approval.id, action="ncm.accept", before=sku.ncm, after=ncm))
        sku.ncm, task.status = ncm, "confirmed"
    db.commit()
    return dict(sku_id=sku_id, ncm=sku.ncm, status=task.status)
