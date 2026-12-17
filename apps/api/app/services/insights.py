"""Seller rules. Monetary evidence and campaign priorities use BRL cents."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from math import ceil
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import delete

from app.models.inventory import Warehouse
from app.models.operations import Campaign, Daily, Insight, Position
from app.models.orders import Order
from app.models.sku import Sku
from app.scope import scope, scoped
from app.services.product_ads import diagnostics
from app.services.inventory import low_threshold
from app.services.strategy import COLD, STABLE, policies, progress, cold_alerts

BRT = timezone(timedelta(hours=-3))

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


def advertising(name, spend, sales, orders, impressions, clicks, budget, roas=None):
    if not roas:
        return
    excess = max(0, spend - Decimal(sales) / roas)
    impact = f"超目标花费 R$ {excess / 100:,.2f}"

    def rule(code, message, facts, actions, estimate, severity="warning"):
        return finding("活动", name, code, excess, message, facts, actions, estimate, severity)

    if spend and not orders:
        yield rule("SPEND_NO_ORDER", "花了钱没单", [("花费", spend, 0), ("订单", 0, 1)],
                   ["暂停"], "先积累自然单或低价活动成交", "critical")
    elif spend and excess:
        actual = Decimal(sales) / spend
        yield rule("ROAS_BELOW_TARGET", f"ROAS {actual:.2f} 低于目标 {roas:.2f}",
                   [("ROAS", actual, roas), ("花费", spend, Decimal(sales) / roas)],
                   ["调整目标 ROAS"], impact)
    if impressions >= 10000 and clicks * 100 < impressions:
        yield rule("HIGH_IMP_LOW_CTR", "高曝光、点击率低",
                   [("展现", impressions, 10000), ("CTR (%)", clicks * 100 / impressions, 1)],
                   ["改主图"], "点击增量未接入")
    if clicks >= 20 and not orders:
        yield rule("CLICK_NO_CONVERT", "有点击未成交", [("点击", clicks, 20), ("订单", 0, 1)],
                   ["改售价"], "销售影响未接入")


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


def campaign_label(c):
    # Render old demo fixtures without rewriting persisted approvals or campaign history.
    return c.name.split(" · ")[0] + " · Product Ads" if "keyword" in c.targeting else c.name


def evaluate(db, start, end, now, stages):
    skus = {s.id: s.sku_code for s in db.scalars(scoped(Sku))}
    warehouses = {w.id: w.code for w in db.scalars(scoped(Warehouse))}
    positions = {}
    for p in db.scalars(scoped(Position)):
        positions[p.sku_id, p.warehouse_id] = p
        threshold = low_threshold(p)
        if p.available < threshold:
            out = p.available <= 0
            gap = threshold - p.available
            yield finding("SKU", f"{skus[p.sku_id]} · {warehouses[p.warehouse_id]}",
                          "OUT_OF_STOCK" if out else "LOW_STOCK", gap, "缺货" if out else "低库存",
                          [("可用库存", p.available, threshold)], ["补货"], f"补至安全线需 {gap} 件",
                          "critical" if out else "warning")
    active = scoped(Order).where(Order.queue.notin_([5, 6]), Order.deadline.is_not(None))
    risks = Counter()
    for order in db.scalars(active.order_by(Order.deadline)):
        facts = list(fulfillment(order, positions.get((order.sku_id, order.warehouse_id)), now))
        if facts:
            risks[order.sku_id] += 1
        yield from facts

    plans = list(policies(db, db.scalars(scoped(Campaign).order_by(Campaign.id))))
    first = min([start] + [p.started for _, _, p, _ in plans if p.started])
    series = defaultdict(list)
    for r in db.scalars(scoped(Daily).where(Daily.date.between(first, max(now.date(), end))).order_by(Daily.date)):
        series[r.campaign_id].append(r)
    # A shared listing cap applies once to all campaigns inheriting the same phase.
    links = defaultdict(list)
    for c, source, policy, options in plans:
        if source != "活动" and c.listing:
            links[(c.listing, source, c.sku_id if source == "SKU" else None, policy.started)].append(c.id)
    for c, source, policy, options in plans:
        ids = links.get((c.listing, source, c.sku_id if source == "SKU" else None, policy.started), [c.id])
        phase = [r for cid in ids for r in series[cid] if policy.started and policy.started <= r.date <= now.date()]
        state = progress(policy, phase, now.date(), len(ids))
        ads, closed, target = diagnostics(c, policy, series[c.id], start, end, now.date())
        stages[c.id] = dict(productAds=ads, source=source, policy=policy, options=options, progress=state, listing=c.listing)
        if c.paused or not policy.started or policy.started > now.date():
            continue
        if policy.strategy == STABLE:
            rows = closed
            if len(rows) >= 2:
                yield from advertising(campaign_label(c), int(sum(r.spend for r in rows)*100),
                                       int(sum(r.sales for r in rows)*100), sum(r.orders for r in rows),
                                       sum(r.impressions for r in rows), sum(r.clicks for r in rows),
                                       int(sum(r.budget for r in rows)*100), target)
        elif policy.strategy == COLD:
            available = [p.available for p in positions.values() if p.sku_id == c.sku_id]
            out = bool(available) and sum(available) <= 0
            for code, message, evidence, action in cold_alerts(policy, phase, state, out, risks[c.sku_id]):
                yield finding("活动", campaign_label(c), code, 0, message, [evidence], [action],
                              "冷启动止损检查", "critical")


def current(db, days=30, end=None, now=None, stages=None):
    now = now or datetime.now(BRT)
    end = end or now.date()
    facts = evaluate(db, end - timedelta(days=days - 1), end, now, stages if stages is not None else {})
    return sorted(facts, key=lambda x: (x.objectType, -x.priority))


def refresh(db):
    db.flush()
    rows = current(db)
    db.execute(delete(Insight).filter_by(**scope()))
    db.add_all(Insight(**scope(), key=r.id, snapshot=r.model_dump()) for r in rows)


def ad_summary(rows, findings, stages):
    active = {f.object for f in findings if f.objectType == "活动" and f.severity != "info"}
    stable = {f.object for f in findings if f.objectType == "活动" and f.severity != "info"
              and stages[f.object] == STABLE}
    cold = len(active - stable)
    overall = "暂无广告投入"
    sales = sum(r["sales"] for r in rows)
    spend = sum(r["spend"] for r in rows)
    if spend:
        overall = f"整体 ROAS {Decimal(sales) / spend:.2f}"
    return f"{overall} · 稳定盈利期 {len(stable)} 条需处理，冷启动 {cold} 条触发止损或履约提醒。"
