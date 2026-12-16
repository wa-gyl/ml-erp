"""Stage policy and measured progress. All rates are percentage points."""
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from pydantic import Field, model_validator

from app.auth import Input
from app.models.operations import Strategy
from app.scope import scoped

COLD = "冷启动低价低ROI"
STABLE = "稳定盈利"
CLEAR = "清仓引流"
UNSET = "未设"


class Policy(Input):
    strategy: Literal["冷启动低价低ROI", "稳定盈利", "清仓引流", "未设"]
    started: date | None = None
    target_roas: Decimal | None = Field(None, gt=0, max_digits=12, decimal_places=2)
    loss_limit: Decimal | None = Field(None, ge=0, max_digits=12, decimal_places=2)
    watch_days: int | None = Field(None, ge=1, le=36500)
    goal_orders: int | None = Field(None, ge=0, le=2147483647)
    goal_reviews: int | None = Field(None, ge=0, le=2147483647)
    ctr_floor: Decimal | None = Field(None, ge=0, le=100, decimal_places=2)
    cvr_floor: Decimal | None = Field(None, ge=0, le=100, decimal_places=2)

    @model_validator(mode="after")
    def valid_start(self):
        if self.strategy != UNSET and not self.started:
            raise ValueError("请设置阶段开始日")
        return self


def references(c):
    return {"活动": str(c.id), "链接": c.listing, "SKU": str(c.sku_id)}


def policies(db, campaigns):
    by_ref = {(p.level, p.ref): Policy.model_validate(p, from_attributes=True)
              for p in db.scalars(scoped(Strategy))}
    for c in campaigns:
        options = {level: by_ref.get((level, ref)) for level, ref in references(c).items() if ref}
        source = next((k for k, p in options.items() if p and p.strategy != UNSET), None)
        yield c, source, options.get(source) or Policy(strategy=UNSET), options


COSTS = {"purchase": "采购", "inbound": "头程", "commission": "佣金", "last_mile": "尾程",
         "packing": "打包", "spend": "广告", "return_loss": "退款退货损失"}


def realized(facts):
    if any(facts.get(k) is None for k in (*COSTS, "total")):
        return None
    return Decimal(facts["total"]) - sum(Decimal(facts[k]) for k in COSTS)


def progress(policy, rows, end, campaigns=1):
    elapsed = max(0, (end - policy.started).days + 1) if policy.started else 0
    complete = elapsed > 0 and len(rows) == elapsed * campaigns
    missing = [label for k, label in COSTS.items() if any(getattr(r, k) is None for r in rows)]
    if not complete:
        missing.append("阶段日报")
    profit = None if missing else sum(realized(vars(r)) for r in rows)
    return dict(elapsed=elapsed, missing=missing,
                days=len({r.date for r in rows if r.spend > 0 or r.impressions > 0}) if complete else None,
                loss=f"{max(Decimal(0), -profit):.2f}" if profit is not None else None,
                orders=sum(r.orders for r in rows) if complete else None,
                reviews=sum(r.reviews for r in rows) if complete and all(r.reviews is not None for r in rows) else None)


def cold_alerts(p, rows, state, out, blocked):
    loss = state["loss"]
    if p.loss_limit is not None and loss is not None and Decimal(loss) >= p.loss_limit:
        yield "LOSS_LIMIT", "累计亏损已达上限", ("累计亏损 R$", str(loss), str(p.loss_limit)), "暂停"
    # Carry unused daily allowance across the phase; one day alone is inconclusive.
    closed = [r for r in rows if r.date < p.started + timedelta(days=state["elapsed"] - 1)]
    if state["orders"] is not None and len({r.date for r in closed}) >= 2:
        cost, budget = sum(r.spend for r in closed), sum(r.budget for r in closed)
        if cost > budget:
            yield "OVER_BUDGET", "阶段累计花费超预算", ("累计花费 R$", str(cost), str(budget)), "暂停"
    if p.watch_days and state["elapsed"] > p.watch_days:
        yield "WATCH_EXPIRED", "已超过观察期", ("阶段天数", state["elapsed"], p.watch_days), "暂停"
    if state["orders"] is not None:
        clicks = sum(r.clicks for r in rows)
        for metric, value, total, minimum, floor, action in (
            ("CTR", clicks, sum(r.impressions for r in rows), 10000, p.ctr_floor, "改主图"),
            ("CVR", state["orders"], clicks, 20, p.cvr_floor, "暂停"),
        ):
            if floor is not None and total >= minimum and value * 100 < total * floor:
                rate = Decimal(value * 100) / total
                yield metric + "_STOP", metric + " 低于止损线", (metric + " (%)", f"{rate:.4f}", str(floor)), action
    if out:
        yield "OUT_OF_STOCK", "已断货", ("可用库存", 0, 1), "补货"
    if blocked:
        yield "FULFILLMENT_RISK", "存在履约风险", ("风险订单", blocked, 0), "暂停"
