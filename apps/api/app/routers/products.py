from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import Field

from app.agents.ncm import FakeNcmProvider
from app.auth import Input, user
from app.models.sku import Sku
from app.routers.operations import ApprovalView, DB, submit
from app.routers.skus import sku_or_404
from app.scope import scoped
from app.services.insights import BRT
from app.services.products import mappings, product_report

router = APIRouter(prefix="/api/v1", tags=["商品运营"], dependencies=[Depends(user)])


class Pair(Input):
    request_id: UUID
    unit: str | None = Field(min_length=1, max_length=120)


class Review(Input):
    request_id: UUID
    ncm: str | None = Field(pattern=r"^[0-9]{8}$")


class Rename(Input):
    request_id: UUID
    name: str = Field(min_length=1, max_length=255)


@router.get("/ops/mappings")
def listing_pairs(db: DB):
    return mappings(db)


@router.put("/ops/mappings/{key}", status_code=202, response_model=ApprovalView)
def pair(key: int, data: Pair, db: DB):
    return submit(db, "pair", key, "配对仓库 SKU" if data.unit else "解除配对", {"unit": data.unit}, data.request_id)


@router.post("/skus/{sku_id}/suggest-ncm")
def suggest(sku=Depends(sku_or_404)):
    return FakeNcmProvider().suggest(sku)


@router.get("/tax/pending")
def pending(db: DB):
    provider = FakeNcmProvider()
    return [dict(sku=s.sku_code, title=s.name, status=s.ncm_review or "待确认", **provider.suggest(s))
            for s in db.scalars(scoped(Sku).filter_by(ncm=None).order_by(Sku.id))]


@router.post("/skus/{sku_id}/ncm", status_code=202, response_model=ApprovalView)
def review(sku_id: int, data: Review, db: DB):
    return submit(db, "ncm", sku_id, "人工确认 NCM" if data.ncm else "标记需补参数",
                  {"ncm": data.ncm}, data.request_id)


@router.get("/ops/products")
def analysis(db: DB, day: date | None = None, search: str = "",
             minimum: Annotated[int | None, Query(ge=0)] = None,
             maximum: Annotated[int | None, Query(ge=0)] = None):
    return product_report(db, day or datetime.now(BRT).date(), search.strip(), minimum, maximum)


@router.patch("/ops/products/{key}", status_code=202, response_model=ApprovalView)
def rename(key: int, data: Rename, db: DB):
    return submit(db, "rename", key, "修改商品名称", {"name": data.name}, data.request_id)
