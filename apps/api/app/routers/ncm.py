from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import Field

from app.agents.ncm import CATALOG, FakeNcmProvider
from app.auth import Input, approved, owner
from app.models.ncm import InvoiceQueue, Task
from app.models.sku import Sku
from app.routers.skus import DB
from app.scope import scope, scoped
from app.services.ncm import MissingNcm, decide, locked, run_batch, schedule

router = APIRouter(prefix="/api/v1", dependencies=[Depends(owner)])


class Batch(Input):
    sku_ids: list[int] = Field(min_length=20, max_length=50)


class Choice(Input):
    ncm: str = Field(pattern="^[0-9]{8}$")


@router.post("/skus/{sku_id}/suggest-ncm")
def suggest(sku_id: int, db: DB):
    sku, task = locked(db, sku_id)
    result = FakeNcmProvider().suggest(sku)
    if not sku.ncm:
        if task is None:
            task = Task(**scope(), sku_id=sku_id)
            db.add(task)
        task.status, task.result = "ready", result
        db.commit()
    return result


@router.post("/tax/batch", status_code=202)
def batch(data: Batch, db: DB, background: BackgroundTasks):
    if len(set(data.sku_ids)) != len(data.sku_ids):
        raise HTTPException(422, "SKU 不可重复")
    schedule(db, data.sku_ids)
    background.add_task(run_batch, db.get_bind(), data.sku_ids)
    return {"queued": len(data.sku_ids)}


@router.get("/tax/pending")
def pending(db: DB):
    tasks = {task.sku_id: task for task in db.scalars(scoped(Task))}
    records = []
    for sku in db.scalars(scoped(Sku).order_by(Sku.id)):
        task = tasks.get(sku.id)
        result = task.result if task and task.result else {}
        top = next(iter(result.get("candidates", [])), {})
        if sku.ncm and (not task or task.status == "confirmed" or top.get("confidence", 1) >= 0.8):
            continue
        records.append(dict(sku_id=sku.id, sku=sku.sku_code, title=sku.name,
                            status=task.status if task else "new", needs_review=True,
                            candidates=result.get("candidates", []), missing=result.get("missing", ["NCM"])))
    return records


@router.post("/skus/{sku_id}/ncm", dependencies=[Depends(approved)])
def accept(sku_id: int, data: Choice, db: DB, actor=Depends(owner)):
    return decide(db, sku_id, actor, data.ncm)


@router.post("/skus/{sku_id}/reject-ncm", dependencies=[Depends(approved)])
def reject(sku_id: int, db: DB, actor=Depends(owner)):
    return decide(db, sku_id, actor, None)


@router.post("/skus/{sku_id}/invoice-queue", dependencies=[Depends(approved)])
def enqueue(sku_id: int, db: DB):
    sku, _ = locked(db, sku_id)
    if sku.ncm not in CATALOG:
        raise MissingNcm()
    if not db.scalar(scoped(InvoiceQueue).filter_by(sku_id=sku_id)):
        db.add(InvoiceQueue(**scope(), sku_id=sku_id))
        db.commit()
    return {"sku_id": sku_id, "status": "queued"}
