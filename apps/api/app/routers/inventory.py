from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import StrictBool
from sqlalchemy.orm import Session

from app.auth import Input, approved, owner
from app.db import session
from app.services import inventory

router = APIRouter(prefix="/api/v1/inventory", dependencies=[Depends(owner)])
DB = Annotated[Session, Depends(session)]


def sources():
    return inventory.Sources()


Clients = Annotated[inventory.Sources, Depends(sources)]


class Decision(Input):
    manual_confirmed: StrictBool = False


@router.get("")
def overview(db: DB, clients: Clients):
    return inventory.dashboard(db, clients)


@router.post("/sync/{source}")
def sync(source: Literal["platform", "wms"], db: DB, clients: Clients):
    return inventory.sync(db, clients, source)


@router.post("/targets/{target_id}/approve", dependencies=[Depends(approved)])
def approve(target_id: int, decision: Decision, db: DB, clients: Clients, user=Depends(owner)):
    return inventory.approve(db, clients, target_id, decision.manual_confirmed, user)
