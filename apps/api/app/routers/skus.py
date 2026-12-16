from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import Input, approved, owner
from app.config import settings
from app.db import session
from app.models.m1 import SkuCost
from app.models.operations import Audit
from app.models.sku import Sku
from app.scope import scope, scoped
from app.services.pricing import Cost, Target, quote

router = APIRouter(prefix="/api/v1/skus", dependencies=[Depends(owner)])
DB = Annotated[Session, Depends(session)]


class NewSku(Input):
    sku_code: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=255)


class CostRecord(Cost):
    id: int
    sku_id: int
    effective_from: datetime


def sku_or_404(sku_id: int, db: DB):
    sku = db.scalar(scoped(Sku).filter_by(id=sku_id))
    if not sku:
        raise HTTPException(404, "SKU 不存在")
    return sku


def costs(sku_id):
    return scoped(SkuCost).filter_by(sku_id=sku_id).order_by(SkuCost.id.desc())


@router.post("", status_code=201, dependencies=[Depends(approved)])
def create_sku(data: NewSku, db: DB):
    sku = Sku(**scope(), **data.model_dump())
    db.add(sku)
    db.add(Audit(**scope(), actor="owner", action="sku.create", subject=data.sku_code, changes=data.model_dump()))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "SKU 编码已存在") from None
    return sku


@router.get("")
def list_skus(db: DB):
    return db.scalars(scoped(Sku).order_by(Sku.id)).all()


@router.get("/{sku_id}")
def get_sku(sku=Depends(sku_or_404)):
    return sku


@router.post("/{sku_id}/costs", status_code=201, dependencies=[Depends(approved)])
def append_cost(data: Cost, db: DB, sku=Depends(sku_or_404)) -> CostRecord:
    cost = SkuCost(**scope(), sku_id=sku.id, purchase_cny=data.purchase_cny,
                   weight_kg=data.weight_kg, carton=data.carton.model_dump(mode="json"))
    db.add(cost)
    db.add(Audit(**scope(), actor="owner", action="sku.cost", subject=sku.sku_code, changes=data.model_dump(mode="json")))
    db.commit()
    return cost


@router.get("/{sku_id}/costs")
def list_costs(db: DB, sku=Depends(sku_or_404)) -> list[CostRecord]:
    return db.scalars(costs(sku.id)).all()


@router.post("/{sku_id}/quote")
def calculate(target: Target, db: DB, sku=Depends(sku_or_404)) -> dict:
    cost = db.scalar(costs(sku.id).limit(1))
    if not cost:
        raise HTTPException(404, "尚未录入成本")
    try:
        return quote(Cost.model_validate(cost, from_attributes=True), target, settings.ML_FREE_SHIPPING_BRL)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
