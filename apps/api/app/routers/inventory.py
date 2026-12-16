from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import StrictBool

from app.auth import Input
from app.routers.integration import user
from app.routers.operations import ApprovalView, Clients, DB, sources, submit
from app.services import inventory

router = APIRouter(prefix="/api/v1/inventory", dependencies=[Depends(user)])


class Decision(Input):
    manual_confirmed: StrictBool = False


@router.get("")
def overview(db: DB, clients: Clients):
    return inventory.dashboard(db, clients or inventory.local_sources(db))


@router.post("/sync/{source}", status_code=202, response_model=ApprovalView)
def sync(source: Literal["platform", "wms"], db: DB):
    return submit(db, "sync", int(source == "wms"), "同步平台库存" if source == "platform" else "同步海外仓",
                  {"source": source})


@router.post("/targets/{target_id}/approve", status_code=202, response_model=ApprovalView)
def approve(target_id: int, decision: Decision, db: DB):
    return submit(db, "push", target_id, "更新模拟平台库存", decision.model_dump())
