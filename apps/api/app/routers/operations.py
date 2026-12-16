"""Local operations. Owner authorization and explicit approval for all changes."""
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StrictBool, model_validator
from sqlalchemy.orm import Session

from app.agents.advisor import OfflineAdvisor
from app.auth import Input, approved, owner
from app.db import session
from app.models.inventory import Warehouse
from app.models.operations import Audit, Campaign, Daily, Position, Step, Store, Ticket
from app.models.orders import Order
from app.scope import scope, scoped
from app.services.insights import BRT, Finding, current, refresh

router = APIRouter(prefix="/api/v1/ops", tags=["本地运营"], dependencies=[Depends(owner)])
DB = Annotated[Session, Depends(session)]
Write = [Depends(approved)]
Count = Annotated[int, Field(ge=0, le=2147483647, strict=True)]
Amount = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Days = Annotated[int, Query(ge=1, le=366)]


class Identity(BaseModel):
    id: int


class Shop(Identity):
    name: str
    site: str
    currency: str


class CampaignView(Identity):
    sku_id: int
    name: str
    paused: bool
    bid: Decimal
    budget: Decimal
    targeting: dict


class Metrics(Input):
    impressions: Count
    clicks: Count
    orders: Count
    units: Count
    organic: Count
    visits: Count
    spend: Amount
    sales: Amount
    total: Amount
    budget: Amount

    @model_validator(mode="after")
    def consistent(self):
        if (self.clicks > self.impressions or self.orders > self.units or self.sales > self.total
                or (not self.orders and (self.units or self.sales))):
            raise ValueError("指标不一致")
        return self


class DailyView(Metrics):
    campaign_id: int
    date: date


class WarehouseView(Identity):
    code: str
    kind: str


class InventoryView(Identity):
    warehouse_id: int
    sku_id: int
    available: int
    transit: int
    safety: int
    mapped: bool


class OrderView(Identity):
    number: str
    sku_id: int
    warehouse_id: int
    queue: int
    deadline: datetime
    qty: int
    price: Decimal
    buyer: str
    city: str
    variant: str
    shipping_service: str | None
    label_status: str | None
    invoice_status: str | None
    task: str | None
    failure: str | None
    allowed_at: datetime | None
    address_missing: bool


class StepView(Identity):
    order_id: int
    queue: int
    action: str
    failed: bool
    created_at: datetime


class TicketView(Identity):
    order_id: int
    category: str
    state: str
    message: str
    translation: str


class AuditView(Identity):
    actor: str
    action: str
    subject: str
    changes: dict
    created_at: datetime


class Pause(Input):
    paused: StrictBool


class Balance(Input):
    available: Count
    transit: Count


class TicketState(Input):
    state: Literal["待处理", "处理中", "已完成", "超时"]


class Hold(Input):
    hold: StrictBool


def locked(db, model, key):
    if not db.scalar(scoped(Store).with_for_update()):
        raise HTTPException(409, "请先初始化本地店铺")
    row = db.scalar(scoped(model).filter_by(id=key).with_for_update())
    if not row:
        raise HTTPException(404, "记录不存在")
    return row


def commit(db, action, subject, before, after):
    db.add(Audit(**scope(), actor="owner", action=action, subject=str(subject),
                 changes={"before": before, "after": after}))
    refresh(db)
    db.commit()


@router.get("/stores", response_model=list[Shop])
def stores(db: DB):
    return db.scalars(scoped(Store)).all()


@router.get("/campaigns", response_model=list[CampaignView])
def campaigns(db: DB):
    return db.scalars(scoped(Campaign).order_by(Campaign.id)).all()


@router.get("/daily", response_model=list[DailyView])
def daily(db: DB, days: Days = 30, end: date | None = None, campaign_id: int | None = None):
    end = end or datetime.now(BRT).date()
    query = scoped(Daily).where(Daily.date.between(end - timedelta(days=days-1), end))
    if campaign_id is not None:
        query = query.filter_by(campaign_id=campaign_id)
    return db.scalars(query.order_by(Daily.date, Daily.campaign_id)).all()


@router.get("/warehouses", response_model=list[WarehouseView])
def warehouses(db: DB):
    return db.scalars(scoped(Warehouse).order_by(Warehouse.id)).all()


@router.get("/inventory", response_model=list[InventoryView])
def inventory(db: DB):
    return db.scalars(scoped(Position).order_by(Position.id)).all()


@router.get("/orders", response_model=list[OrderView])
def orders(db: DB, queue: Annotated[int | None, Query(ge=0, le=7)] = None):
    query = scoped(Order).where(Order.number.is_not(None))
    if queue is not None:
        query = query.filter_by(queue=queue)
    return db.scalars(query.order_by(Order.deadline, Order.id)).all()


@router.get("/orders/{order_id}/steps", response_model=list[StepView])
def steps(order_id: int, db: DB):
    return db.scalars(scoped(Step).filter_by(order_id=order_id).order_by(Step.id)).all()


@router.get("/tickets", response_model=list[TicketView])
def tickets(db: DB, order_id: int | None = None):
    query = scoped(Ticket)
    if order_id is not None:
        query = query.filter_by(order_id=order_id)
    return db.scalars(query.order_by(Ticket.id)).all()


@router.get("/insights", response_model=list[Finding])
def insights(db: DB, days: Days = 30, end: date | None = None,
             object_type: Literal["活动", "SKU", "订单"] | None = None):
    """日期仅用于广告，订单时限和库存按当前事实重算。"""
    return [i for i in current(db, days, end) if object_type is None or i.objectType == object_type]


@router.get("/advisor")
def advisor():
    return OfflineAdvisor().advise([])


@router.get("/audit", response_model=list[AuditView])
def audit(db: DB):
    return db.scalars(scoped(Audit).order_by(Audit.id.desc()).limit(50)).all()


@router.patch("/campaigns/{key}", dependencies=Write, response_model=CampaignView)
def campaign_state(key: int, data: Pause, db: DB):
    row = locked(db, Campaign, key)
    before = row.paused
    row.paused = data.paused
    commit(db, "campaign.paused", key, before, row.paused)
    return row


@router.put("/campaigns/{key}/daily/{day}", dependencies=Write, response_model=DailyView)
def record_metrics(key: int, day: date, data: Metrics, db: DB):
    locked(db, Campaign, key)
    row = db.scalar(scoped(Daily).filter_by(campaign_id=key, date=day))
    before = Metrics.model_validate(row, from_attributes=True).model_dump(mode="json") if row else None
    if not row:
        row = Daily(**scope(), campaign_id=key, date=day)
        db.add(row)
    for name, value in data.model_dump().items():
        setattr(row, name, value)
    commit(db, "campaign.daily", f"{key}/{day}", before, data.model_dump(mode="json"))
    return row


@router.put("/inventory/{key}", dependencies=Write, response_model=InventoryView)
def record_balance(key: int, data: Balance, db: DB):
    row = locked(db, Position, key)
    before = dict(available=row.available, transit=row.transit)
    row.available, row.transit = data.available, data.transit
    commit(db, "inventory.balance", key, before, data.model_dump())
    return row


@router.patch("/tickets/{key}", dependencies=Write, response_model=TicketView)
def ticket_state(key: int, data: TicketState, db: DB):
    row = locked(db, Ticket, key)
    before = row.state
    row.state = data.state
    commit(db, "ticket.state", key, before, row.state)
    return row


@router.patch("/orders/{key}/hold", dependencies=Write, response_model=OrderView)
def hold_order(key: int, data: Hold, db: DB):
    row = locked(db, Order, key)
    if not row.number or row.queue == 5 or (row.queue == 6) == data.hold:
        raise HTTPException(409, "当前订单状态不允许此操作")
    before = row.queue
    if data.hold:
        row.queue = 6
    else:
        previous = db.scalar(scoped(Step).filter_by(order_id=key).where(Step.queue != 6)
                             .order_by(Step.id.desc()).limit(1))
        row.queue = previous.queue if previous else 0
    db.add(Step(**scope(), order_id=key, queue=row.queue,
                action="搁置" if data.hold else "恢复", failed=False))
    commit(db, "order.hold", key, before, row.queue)
    return row
