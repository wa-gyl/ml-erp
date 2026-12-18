"""Local operations. Owner authorization and explicit approval for all changes."""
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import UUID
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StrictBool, model_validator
from sqlalchemy.orm import Session

from app.agents.advisor import Advice, OfflineAdvisor
from app.auth import Input, user
from app.models.operations import OperationApproval
from app.services.approval import lock_store, locked, plan
from app.services.workspace import workspace
from app.services import inventory as stock, integration, ledger
from app.models.sku import Sku
from sqlalchemy.exc import IntegrityError
from app.services.strategy import Policy
from app.db import session
from app.models.inventory import Warehouse
from app.models.operations import Audit, Campaign, Daily, Position, Step, Store, Ticket
from app.models.orders import Order
from app.scope import scope, scoped
from app.services.insights import BRT, Finding, current, refresh

router = APIRouter(prefix="/api/v1/ops", tags=["本地运营"], dependencies=[Depends(user)])
DB = Annotated[Session, Depends(session)]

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
    target_metric: Literal["ROAS", "ACOS"] | None
    target_value: Decimal | None
    daily_budget: Decimal
    launched_on: date | None
    adjusted_on: date | None
    bid: Decimal
    budget: Decimal
    targeting: dict


class Metrics(Input):
    exhausted_early: StrictBool | None = None
    purchase: Amount | None = None
    inbound: Amount | None = None
    commission: Amount | None = None
    last_mile: Amount | None = None
    packing: Amount | None = None
    return_loss: Amount | None = None
    reviews: Count | None = None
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
    note: str | None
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
    note: str = Field(default="", max_length=2000)
    state: Literal["待处理", "处理中", "已完成", "超时"]


class Hold(Input):
    hold: StrictBool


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
def advisor(db: DB):
    facts = current(db)
    result = OfflineAdvisor().advise(facts)
    if isinstance(result, Advice) and not set(result.evidenceIds) <= {f.id for f in facts}:
        raise HTTPException(422, "建议缺少可核验的依据")
    return result


@router.get("/audit", response_model=list[AuditView])
def audit(db: DB):
    return db.scalars(scoped(Audit).order_by(Audit.id.desc()).limit(50)).all()


class Proposal(Input):
    kind: Literal["campaign", "order"]
    key: int
    action: str = Field(min_length=1, max_length=24)
    value: str = Field(default="", max_length=200)
    retry: StrictBool = False


class Decision(Input):
    approve: StrictBool


class ApprovalView(Identity):
    execution_error: str | None
    kind: str
    key: int
    subject: str
    action: str
    before: dict
    after: dict
    status: str
    requested_by: str
    created_at: datetime
    decided_by: str | None
    decided_at: datetime | None


def log(db, a):
    changes = dict(approval_id=a.id, status=a.status, before=a.before, after=a.after)
    if a.execution_error:
        changes["execution_error"] = a.execution_error
    db.add(Audit(**scope(), actor=a.decided_by or a.requested_by, action=a.action, subject=a.subject,
                 changes=changes))


def submit(db, kind, key, action, command, request_id=None):
    lock_store(db)
    if request_id:
        request_id = str(request_id)
        if db.scalar(scoped(OperationApproval).filter_by(request_id=request_id)):
            raise HTTPException(409, "该请求已提交，请在审批中心核对")
    _, subject, before, after = plan(db, kind, key, action, command)
    if kind in ("order", "shipping"):
        ids = set(command.get("ids", [key]))
        for other in db.scalars(scoped(OperationApproval).filter_by(status="pending")
                                .where(OperationApproval.kind.in_(("order", "shipping")))):
            if ids.intersection(other.command.get("ids", [other.key])):
                raise HTTPException(409, "订单已有待审单，请先到审批中心处理")
    pending = scoped(OperationApproval).filter_by(kind=kind, status="pending")
    if kind not in ("ncm", "pair", "rename"):
        pending = pending.filter_by(subject=subject)
    if kind != "strategy":
        pending = pending.filter_by(key=key)
    if kind == "entry" and command["book"] != "purchase":
        pending = pending.filter_by(command=command)
    if db.scalar(pending):
        raise HTTPException(409, "已有待审单，请先到审批中心处理")
    a = OperationApproval(**scope(), request_id=request_id, kind=kind, key=key, subject=subject, action=action,
                          before=before, after=after, command=command, status="pending", requested_by="owner")
    db.add(a)
    db.flush()
    log(db, a)
    db.commit()
    return a


@router.get("/approvals", response_model=list[ApprovalView])
def approvals(db: DB):
    return db.scalars(scoped(OperationApproval).order_by(OperationApproval.id.desc())).all()


@router.put("/campaigns/{key}/strategy/{level}", status_code=202, response_model=ApprovalView)
def change_strategy(key: int, level: Literal["SKU", "链接", "活动"], data: Policy, db: DB):
    """全量替换该层打法。未设时继承下一层。"""
    return submit(db, "strategy", key, "调整打法", dict(level=level, policy=data.model_dump(mode="json")))


@router.post("/approvals", status_code=202, response_model=ApprovalView)
def propose(data: Proposal, db: DB):
    if data.kind == "order" and data.action not in (
        "分仓", "搁置", "恢复", "恢复待分配", "补地址", "推仓", "开票", "取面单", "打单", "发货", "确认揽收"
    ):
        raise HTTPException(409, "请在订单处理页提交对应操作")
    return submit(db, data.kind, data.key, data.action, dict(value=data.value, retry=data.retry))


class Shipping(Input):
    ids: list[Annotated[int, Field(gt=0, strict=True)]] = Field(min_length=1, max_length=100)
    request_id: UUID
    action: Literal["同步订单", "生成波次", "拣货", "分拣", "组包", "打印", "自动打单", "模拟打印失败",
                    "开票", "模拟开票失败", "开始上传", "模拟上传失败", "完成上传", "推仓", "发货",
                    "确认揽收", "搁置", "恢复"]
    template: Literal["热敏 100×150", "A4"] = "热敏 100×150"


@router.post("/shipping", status_code=202, response_model=ApprovalView)
def shipping(data: Shipping, db: DB):
    ids = sorted(set(data.ids))
    if len(ids) != len(data.ids):
        raise HTTPException(422, "订单重复")
    value = "W-" + data.request_id.hex if data.action == "生成波次" else data.template
    return submit(db, "shipping", ids[0], data.action, dict(ids=ids, value=value, retry=True), data.request_id)


def sources():
    return None


Clients = Annotated[stock.Sources | None, Depends(sources)]


@router.post("/approvals/{key}/decision", response_model=ApprovalView)
def decide(key: int, data: Decision, db: DB, clients: Clients, actor=Depends(user)):
    lock_store(db)
    a = locked(db, OperationApproval, key)
    if a.status != "pending":
        raise HTTPException(409, "审批单已处理，请刷新")
    if data.approve:
        row, subject, before, after = plan(db, a.kind, a.key, a.action, a.command)
        if (subject, before, after) != (a.subject, a.before, a.after):
            raise HTTPException(409, "原值已变化，请拒绝旧单并重新提交")
        if a.kind in ("sync", "push"):
            clients = clients or stock.local_sources(db)
            try:
                if a.kind == "sync":
                    stock.sync(db, clients, a.command["source"], commit=False)
                else:
                    result = stock.approve(db, clients, a.key, a.command["manual_confirmed"], actor)
                    if result["status"] != "done":
                        raise HTTPException(409, "该推送已处理，请重新同步")
                    if row:
                        row.platform_quantity = after["quantity"]
            except stock.ExecutionFailure as exc:
                a.status, a.decided_by, a.decided_at = "approved", actor, datetime.now(BRT)
                a.execution_error = exc.detail
                log(db, a)
                db.commit()
                raise
        if a.kind == "pair":
            pos = locked(db, Position, a.key)
            row.enabled = pos.mapped = bool(after["wms_sku"])
            row.changed_at = datetime.now(BRT)
            if pos.mapped and pos.platform_quantity is None:
                pos.platform_quantity = 0
        if a.kind == "setting":
            result = integration.execute(db, row, a, actor)
            a.after = {**result["values"], "status": result["status"]}
            a.execution_error = result["values"].get("error") or None
        if a.kind == "entry":
            row.approval_id = a.id
        if a.kind == "shipping":
            for order in row:
                for field, value in after[order.number].items():
                    if before[order.number][field] != value:
                        setattr(order, field, value)
                action = a.action
                if "打印" in action or action == "自动打单":
                    action += " · " + a.command["value"]
                db.add(Step(**scope(), order_id=order.id, queue=order.queue, action=action,
                            failed=a.action.endswith("失败")))
            row = None
        for field, value in ({} if a.kind in ("shipping", "sync", "push", "cost", "setting", "pair", "ml_oauth") else after).items():
            if before.get(field) != value:
                if value is not None and row.__table__.c[field].type.python_type is Decimal:
                    value = Decimal(value)
                if field in ("started", "day") and value:
                    value = date.fromisoformat(value)
                setattr(row, field, value)
        if a.kind == "campaign" and a.action in ("调整目标 ROAS", "改预算"):
            row.adjusted_on = datetime.now(BRT).date()
        if row is not None:
            db.add(row)
        if a.kind == "sku":
            try:
                db.flush()
            except IntegrityError:
                db.rollback()
                raise HTTPException(409, "SKU 编码不可用") from None
        if a.kind == "order":
            db.add(Step(**scope(), order_id=a.key, queue=row.queue, action=a.action, failed=False))
    a.status = "approved" if data.approve else "rejected"
    a.decided_by, a.decided_at = actor, datetime.now(BRT)
    log(db, a)
    if data.approve:
        refresh(db)
    db.commit()
    return a


@router.patch("/campaigns/{key}", status_code=202, response_model=ApprovalView)
def campaign_state(key: int, data: Pause, db: DB):
    return submit(db, "campaign", key, "暂停" if data.paused else "恢复", {})


@router.put("/campaigns/{key}/daily/{day}", status_code=202, response_model=ApprovalView)
def record_metrics(key: int, day: date, data: Metrics, db: DB):
    return submit(db, "daily", key, "campaign.daily", dict(date=day.isoformat(), metrics=data.model_dump(mode="json", exclude_unset=True)))


@router.put("/inventory/{key}", status_code=202, response_model=ApprovalView)
def record_balance(key: int, data: Balance, db: DB):
    return submit(db, "inventory", key, "inventory.balance", data.model_dump())


@router.patch("/tickets/{key}", status_code=202, response_model=ApprovalView)
def ticket_state(key: int, data: TicketState, db: DB):
    return submit(db, "ticket", key, "ticket.state", data.model_dump(exclude_unset=True))


@router.patch("/orders/{key}/hold", status_code=202, response_model=ApprovalView)
def hold_order(key: int, data: Hold, db: DB):
    return submit(db, "order", key, "搁置" if data.hold else "恢复", {})


@router.get("/workspace")
def seller_workspace(db: DB, days: Days = 30, end: date | None = None):
    """店铺运营视图。广告金额为分，含上一个等长周期，订单时间为毫秒时间戳。"""
    return workspace(db, days, end)


@router.get("/stock-room")
def stock_room(db: DB):
    products = {s.id: s.sku_code for s in db.scalars(scoped(Sku))}
    warehouses = {w.id: w.code for w in db.scalars(scoped(Warehouse))}
    rows = []
    for p in db.scalars(scoped(Position).order_by(Position.id)):
        if p.sku_id not in products or p.warehouse_id not in warehouses:
            continue
        target = max(0, stock.stock_limit(p.available, p.capacity, p.safety)) if p.mapped and p.capacity is not None else None
        rows.append(dict(id=p.id, sku=products[p.sku_id], warehouse=warehouses[p.warehouse_id],
                         available=p.available, transit=p.transit, safety=p.safety, target=target,
                         mapped=p.mapped, risk=p.available < stock.low_threshold(p)))
    ledger = [dict(id=a.id, subject=a.subject, at=a.decided_at, actor=a.decided_by,
                   before=a.before, after=a.after, delta=a.after["available"] - a.before["available"])
              for a in db.scalars(scoped(OperationApproval).filter_by(kind="inventory", status="approved")
                                  .order_by(OperationApproval.decided_at.desc()))]
    return dict(rows=rows, ledger=ledger, total=sum(r["available"] for r in rows),
                transit=sum(r["transit"] for r in rows), low=sum(r["risk"] for r in rows),
                missing=sum(not r["mapped"] for r in rows))


@router.get("/ledger/{book}")
def entries(book: ledger.Book, db: DB, start: date | None = None, end: date | None = None,
            category: str | None = None):
    return ledger.report(db, book, start, end, category)


@router.post("/ledger", status_code=202, response_model=ApprovalView)
def register(data: Annotated[ledger.Purchase | ledger.Fee | ledger.Profit, Body(discriminator="book")], db: DB):
    action = {"purchase": "登记采购", "full": "登记 FULL 仓费用", "profit": "登记收入或成本"}[data.book]
    command = data.model_dump(mode="json", exclude={"request_id"})
    command["amount"] = f"{data.amount:.2f}"
    return submit(db, "entry", 0, action, command, data.request_id)


@router.patch("/ledger/purchase/{key}", status_code=202, response_model=ApprovalView)
def receive(key: int, data: ledger.Progress, db: DB):
    return submit(db, "receipt", key, "更新入库进度", data.model_dump(exclude={"request_id"}), data.request_id)
