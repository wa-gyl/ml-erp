from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy.orm import Session

from app.auth import Input, user
from app.routers.operations import ApprovalView, submit
from app.config import settings
from app.db import session
from app.models.m1 import SkuCost
from app.models.sku import Sku
from app.scope import scoped
from app.services.pricing import Cost, Target, quote

router = APIRouter(prefix="/api/v1/skus", dependencies=[Depends(user)])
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


@router.post("", status_code=202, response_model=ApprovalView)
def create_sku(data: NewSku, db: DB):
    return submit(db, "sku", 0, "新增商品", data.model_dump())


@router.get("")
def list_skus(db: DB):
    return db.scalars(scoped(Sku).order_by(Sku.id)).all()


@router.get("/catalog")
def catalog(db: DB):
    latest = db.scalars(scoped(SkuCost).distinct(SkuCost.sku_id).order_by(SkuCost.sku_id, SkuCost.id.desc()))
    costs = {c.sku_id: c for c in latest}
    rows = []
    for sku in db.scalars(scoped(Sku).order_by(Sku.id)):
        cost = costs.get(sku.id)
        fact = Cost.model_validate(cost, from_attributes=True) if cost else None
        try:
            result = quote(fact, Target(), settings.ML_FREE_SHIPPING_BRL) if fact else None
            error = None
        except ValueError as exc:
            result, error = None, str(exc)
        rows.append(dict(id=sku.id, sku=sku.sku_code, name=sku.name, ncm=sku.ncm, ncm_review=sku.ncm_review, cost=fact, quote=result, error=error))
    return rows


@router.get("/{sku_id}")
def get_sku(sku=Depends(sku_or_404)):
    return sku


@router.post("/{sku_id}/costs", status_code=202, response_model=ApprovalView)
def append_cost(data: Cost, db: DB, sku=Depends(sku_or_404)):
    return submit(db, "cost", sku.id, "更新成本", data.model_dump(mode="json"))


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


class Trial(Input):
    cost: Cost
    target: Target


@router.post("/{sku_id}/preview")
def preview(data: Trial, sku=Depends(sku_or_404)):
    try:
        return quote(data.cost, data.target, settings.ML_FREE_SHIPPING_BRL)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
