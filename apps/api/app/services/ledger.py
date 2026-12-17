from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import Field, model_validator

from app.auth import Input
from app.models.operations import LedgerEntry
from app.scope import scope, scoped

Book = Literal["purchase", "full", "profit"]
CATEGORIES = {
    "full": ["仓储费", "操作费", "入库费", "出库费", "贴标费", "其它"],
    "profit": ["销售额", "平台佣金", "尾程", "头程", "采购成本", "打包", "广告", "退款"],
}
STATES = ["待下单", "已下单", "在途", "已到仓"]


class Entry(Input):
    request_id: UUID
    day: date
    category: str = Field(min_length=1, max_length=60)
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    note: str = Field(default="", max_length=500)


class Fee(Entry):
    book: Literal["full"]
    warehouse: str = Field(min_length=1, max_length=100)


class Profit(Entry):
    book: Literal["profit"]


class Purchase(Entry):
    book: Literal["purchase"]
    number: str = Field(min_length=1, max_length=80)
    supplier: str = Field(min_length=1, max_length=120)
    sku_count: int = Field(gt=0, le=1000000, strict=True)
    units: int = Field(gt=0, le=1000000, strict=True)

    @model_validator(mode="after")
    def check_units(self):
        if self.units < self.sku_count:
            raise ValueError("件数不足")
        return self


class Progress(Input):
    request_id: UUID
    state: Literal["已下单", "在途", "已到仓"]
    received: int = Field(ge=0, le=1000000, strict=True)


def new_entry(db, command):
    book = command["book"]
    data = dict(command)
    if book == "purchase":
        number = data["number"]
        if db.scalar(scoped(LedgerEntry).filter_by(book=book, number=number)):
            raise HTTPException(409, "采购单号已存在")
        subject = number
        data.update(state=STATES[0], received=0)
    else:
        if data["category"] not in CATEGORIES[book]:
            raise HTTPException(422, "请选择当前账本的分类")
        subject = f'{data["day"]} · {data["category"]} · R$ {data["amount"]}'
    return LedgerEntry(**scope()), subject, {}, data


def progress(row, command):
    if row.book != "purchase":
        raise HTTPException(404, "采购单不存在")
    state, received = command["state"], command["received"]
    step = STATES.index(state) - STATES.index(row.state)
    if (step not in (0, 1) or (step == 0 and received == row.received)
            or not row.received <= received <= row.units or (state == "已下单" and received)
            or (state == "已到仓") != (received == row.units)):
        raise HTTPException(409, "请按顺序推进采购，累计入库不能减少，全部入库时请选择已到仓")
    return row, row.number, dict(state=row.state, received=row.received), command


def rate(part, total):
    if not total:
        return "—"
    return str((Decimal(part) * 100 / total).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)) + "%"


def profit_summary(totals):
    revenue = totals["销售额"]
    cost = sum(totals.values()) - revenue
    net = revenue - cost
    return {"销售额": str(revenue), "总成本及退款": str(cost), "净利润": str(net), "净利率": rate(net, revenue)}


def profit_view(db, entries, start, end):
    if not entries:
        return None
    first, last = start or entries[-1].day, end or entries[0].day
    span = (last-first).days + 1
    # Bound the comparison by the earliest representable calendar day.
    prior = first - timedelta(days=min(span, first.toordinal()-1))
    earlier = db.scalars(scoped(LedgerEntry).filter_by(book="profit")
                         .where(LedgerEntry.day >= prior, LedgerEntry.day < first)).all()
    def summarize(items):
        totals = dict.fromkeys(CATEGORIES["profit"], Decimal("0.00"))
        for entry in items:
            totals[entry.category] += entry.amount
        result = profit_summary(totals)
        if not any(e.category == "销售额" for e in items):
            result = dict.fromkeys(result, None)
        return result

    daily = {}
    for entry in [*earlier, *entries]:
        daily.setdefault(entry.day, []).append(entry)
    groups = {}
    for label, categories in [("采购与头程", ("采购成本", "头程")), ("履约配送", ("尾程", "打包")),
                              ("平台与广告", ("平台佣金", "广告")), ("退款", ("退款",))]:
        amounts = [e.amount for e in entries if e.category in categories]
        groups[label] = str(sum(amounts)) if amounts else None
    return dict(start=first, end=last, previous=summarize(earlier), current=summarize(entries),
                costs=groups, daily={str(day): summarize(items) for day, items in daily.items()})


def report(db, book, start, end, category):
    if start and end and start > end:
        raise HTTPException(422, "开始日期不能晚于结束日期")
    query = scoped(LedgerEntry).filter_by(book=book)
    if start:
        query = query.where(LedgerEntry.day >= start)
    if end:
        query = query.where(LedgerEntry.day <= end)
    if category and book != "profit":
        query = query.filter_by(category=category)
    entries = db.scalars(query.order_by(LedgerEntry.day.desc(), LedgerEntry.id.desc())).all()
    totals = dict.fromkeys(CATEGORIES.get(book, []), Decimal("0.00"))
    rows = []
    for r in entries:
        totals[r.category] = totals.get(r.category, Decimal("0.00")) + r.amount
        rows.append(dict(id=r.id, day=r.day, category=r.category, amount=str(r.amount), note=r.note,
                         warehouse=r.warehouse, number=r.number, supplier=r.supplier, sku_count=r.sku_count,
                         units=r.units, received=r.received, state=r.state, progress=rate(r.received, r.units),
                         approval_id=r.approval_id))
    total = sum(totals.values(), Decimal("0.00"))
    summary = {"合计": str(total)}
    shares = {}
    if book == "profit":
        revenue = totals["销售额"]
        summary = profit_summary(totals)
        shares = {k: rate(v, revenue) for k, v in totals.items()}
    return dict(rows=rows, profit=profit_view(db, entries, start, end) if book == "profit" else None,
                totals={k: str(v) for k, v in totals.items()}, summary=summary, shares=shares,
                states=STATES, categories=CATEGORIES.get(book, []))
