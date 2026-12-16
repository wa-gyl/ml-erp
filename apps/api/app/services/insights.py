"""Seller rules. Monetary evidence and campaign priorities use BRL cents."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from math import ceil
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import delete, func

from app.models.inventory import Warehouse
from app.models.operations import Campaign, Daily, Insight, Position
from app.models.orders import Order
from app.models.sku import Sku
from app.scope import scope, scoped

BRT = timezone(timedelta(hours=-3))
TARGET = 15
URGENT_MINUTES = 120
NEXT = ("分仓", "开票", "发货", "取面单", "确认揽收", "查看详情", "恢复待分配", "推仓")


class Evidence(BaseModel):
    field: str
    value: int | float | str
    benchmark: int | float | str


class Suggestion(BaseModel):
    action: str
    button: str


class Finding(BaseModel):
    id: str
    objectType: Literal["活动", "SKU", "订单"]
    object: str
    reasonCode: str
    severity: Literal["critical", "warning", "info"]
    evidence: list[Evidence]
    suggestedAction: list[Suggestion]
    estimatedImpact: str
    priority: float
    message: str


def finding(kind, name, code, priority, message, evidence, actions, impact, severity="warning"):
    return Finding(
        id=f"{kind}:{name}:{code}", objectType=kind, object=name, reasonCode=code,
        severity=severity, priority=priority, message=message, estimatedImpact=impact,
        evidence=[Evidence(field=k, value=v, benchmark=b) for k, v, b in evidence],
        suggestedAction=[Suggestion(action=a, button=a) for a in actions],
    )


def advertising(name, spend, sales, orders, impressions, clicks, budget):
    excess = max(0, spend * 100 - sales * TARGET) / Decimal(100)
    impact = f"超目标花费 R$ {excess / 100:,.2f}"

    def rule(code, message, facts, actions, estimate, severity="warning"):
        return finding("活动", name, code, excess, message, facts, actions, estimate, severity)

    if spend and not orders:
        yield rule("SPEND_NO_ORDER", "花了钱没单", [("花费", spend, 0), ("订单", 0, 1)],
                   ["暂停"], impact, "critical")
    elif sales and excess:
        rate = 100 * spend / sales
        yield rule("ACOS_OVER_TARGET", f"ACOS {rate:.2f}% 超目标",
                   [("ACOS (%)", rate, TARGET), ("花费", spend, sales * TARGET / 100)],
                   ["调竞价", "暂停"], impact)
    if impressions >= 10000 and clicks * 100 < impressions:
        yield rule("HIGH_IMP_LOW_CTR", "高曝光、点击率低",
                   [("展现", impressions, 10000), ("CTR (%)", clicks * 100 / impressions, 1)],
                   ["改主图"], "点击增量未接入")
    if clicks >= 20 and not orders:
        yield rule("CLICK_NO_CONVERT", "有点击未成交", [("点击", clicks, 20), ("订单", 0, 1)],
                   ["改售价"], "销售影响未接入")
    if spend < budget:
        yield rule("BUDGET_UNUSED", "预算未花完", [("花费", spend, budget)], ["改预算"],
                   f"未使用 R$ {Decimal(budget - spend) / 100:,.2f}", "info")


def fulfillment(o, position, now):
    minutes = ceil((o.deadline - now).total_seconds() / 60)
    blocks = []
    if o.allowed_at and now < o.allowed_at:
        allowed = o.allowed_at.astimezone(BRT).strftime("%m/%d %H:%M")
        blocks.append(("BUFFERING_BLOCKED", allowed + " 前不能开票，等待平台放行",
                       ("允许开票", allowed, "平台放行时间"), "等待放行"))
    if o.address_missing:
        blocks.append(("ADDRESS_MISSING", "收件地址缺失，请补齐", ("地址", 0, 1), "补地址"))
    if position and position.available < o.qty:
        blocks.append(("STOCK_SHORT", "库存不足，请改仓或补货",
                       ("可用库存", position.available, o.qty), "改仓"))
    if not position or not position.mapped:
        blocks.append(("NOT_MAPPED", "仓库 SKU 未映射或冲突", ("配对", 0, 1), "去配对"))
    failures = {
        "推仓失败": ("PUSH_FAILED", "推仓失败 · 仓库未响应", ("推仓", o.failure, "已推仓")),
        "开票失败": ("INVOICE_FAILED", "开票失败 · 发票验证未通过", ("发票", o.failure, "已开票")),
        "平台拒绝": ("LABEL_REJECTED", "平台拒绝面单，请重试", ("面单", o.failure, "已取面单")),
    }
    if o.failure in failures:
        blocks.append((*failures[o.failure], "重试"))
    for code, message, evidence, button in blocks:
        yield finding("订单", o.number, code, -minutes, message, [evidence], [button],
                      "解除履约卡点", "critical")
    if minutes <= URGENT_MINUTES:
        action = "打单" if o.queue == 3 and o.label_status else NEXT[o.queue]
        yield finding("订单", o.number, "ORDER_EXPIRING_OR_OVERDUE", -minutes,
                      "已超时" if minutes <= 0 else "即将超时", [("剩余分钟", minutes, 120)],
                      [blocks[0][-1] if blocks else action], "降低延迟发货风险",
                      "critical" if minutes <= 0 else "warning")


def evaluate(db, start, end, now):
    campaigns = {c.id: c for c in db.scalars(scoped(Campaign).filter_by(paused=False))}
    totals = scoped(Daily).with_only_columns(
        Daily.campaign_id, *[func.sum(c) for c in (Daily.spend, Daily.sales, Daily.orders,
                                                 Daily.impressions, Daily.clicks, Daily.budget)]
    ).where(Daily.date.between(start, end)).group_by(Daily.campaign_id).order_by(Daily.campaign_id)
    for cid, spend, sales, count, impressions, clicks, budget in db.execute(totals):
        if cid in campaigns:
            yield from advertising(campaigns[cid].name, int(spend * 100), int(sales * 100),
                                   count, impressions, clicks, int(budget * 100))
    skus = {s.id: s.sku_code for s in db.scalars(scoped(Sku))}
    warehouses = {w.id: w.code for w in db.scalars(scoped(Warehouse))}
    positions = {}
    for p in db.scalars(scoped(Position)):
        positions[p.sku_id, p.warehouse_id] = p
        threshold = max(2, p.safety)
        if p.available < threshold:
            out = p.available <= 0
            gap = threshold - p.available
            yield finding("SKU", f"{skus[p.sku_id]} · {warehouses[p.warehouse_id]}",
                          "OUT_OF_STOCK" if out else "LOW_STOCK", gap, "缺货" if out else "低库存",
                          [("可用库存", p.available, threshold)], ["补货"], f"补至安全线需 {gap} 件",
                          "critical" if out else "warning")
    active = scoped(Order).where(Order.queue.notin_([5, 6]), Order.deadline.is_not(None))
    for order in db.scalars(active.order_by(Order.deadline)):
        yield from fulfillment(order, positions.get((order.sku_id, order.warehouse_id)), now)


def current(db, days=30, end=None, now=None):
    now = now or datetime.now(BRT)
    end = end or now.date()
    facts = evaluate(db, end - timedelta(days=days - 1), end, now)
    return sorted(facts, key=lambda x: (x.objectType, -x.priority))


def refresh(db):
    db.flush()
    rows = current(db)
    db.execute(delete(Insight).filter_by(**scope()))
    db.add_all(Insight(**scope(), key=r.id, snapshot=r.model_dump()) for r in rows)


def ad_summary(rows, findings, days, high_only=False):
    if not rows:
        return "所选周期暂无广告日报，请检查日期范围。"
    sales = sum(r["sales"] for r in rows)
    spend = sum(r["spend"] for r in rows)
    overall = "暂无广告销售额，ACOS 无法计算"
    if sales:
        rate = Decimal(spend) * 100 / sales
        state = "整体超目标" if rate > TARGET else "整体达标"
        compare = "高于" if rate > TARGET else "低于" if rate < TARGET else "等于"
        overall = f"{state}，ACOS {rate:.2f}% {compare}目标 {TARGET}%"
    high = {f.object: f.priority for f in findings if f.reasonCode in ("SPEND_NO_ORDER", "ACOS_OVER_TARGET")}
    issues = {f.object for f in findings if f.objectType == "活动" and f.severity != "info"}
    count = len(high) if high_only else len(issues)
    if not count:
        return overall + ("，没有高花费低产出活动。" if high_only else "，没有在投活动需要处理。")
    problem = "超目标或花费无单" if count == len(high) else "需要检查"
    extra = sum(high.values()) * 30 / days / 100
    return f"{overall}。{count} 条在投活动{problem}，预计每 30 天超目标花费 R$ {extra:,.2f}。"
