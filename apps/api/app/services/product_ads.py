"""Read-only Product Ads diagnostics. Monetary inputs here are BRL."""
from datetime import timedelta
from decimal import Decimal

from app.services.strategy import STABLE


def objective(metric, value):
    if not value or value <= 0:
        return None
    if metric == "ROAS":
        return value
    if metric == "ACOS":  # legacy percentage points
        return Decimal(100) / value


def economics(price, receipt, cost):
    if None in (price, receipt, cost) or price <= 0:
        return None
    profit = receipt - cost
    result = dict(profit=f"{profit:.2f}", margin=f"{profit * 100 / price:.2f}%", breakEven=None)
    if profit > 0:
        floor = price / profit
        result.update(breakEven=f"{floor:.2f}", lower=f"{floor + Decimal('0.3'):.2f}",
                      upper=f"{floor + Decimal('0.5'):.2f}")
    return result


def observation(start, today):
    if not start:
        return "调整时间未接入"
    age = (today - start).days
    if age < 3:
        return "观察中 · 满 3–4 天再看"
    if age < 7:
        return "可初看 · 约 7 天再评估"
    return "已满 7 天 · 可复盘"


def budget_tip(rows, target):
    # Require consecutive closed days, never infer early exhaustion from spend.
    if len(rows) < 2 or not target:
        return None
    spend = sum(r.spend for r in rows)
    budget = sum(r.budget for r in rows)
    # Period underuse takes precedence over conflicting daily signals.
    if budget > 0 and spend * 100 < budget * 80:
        return "预算使用不足 80%，先查在投商品、库存、价格和目标 ROAS，加预算未必有效"
    a, b = rows[-2:]
    if (b.date == a.date + timedelta(days=1) and
            all(d.exhausted_early and d.budget > 0 and d.spend > 0 and d.sales >= d.spend * target for d in (a, b))):
        return "连续两天日终前用完预算且 ROAS 达标，可考虑增加日均预算"
    return None


def diagnostics(c, policy, series, start, end, today):
    target = (objective(c.target_metric, c.target_value)
              if c.target_metric or c.target_value is not None else policy.target_roas)
    since = c.adjusted_on or c.launched_on
    eligible = bool(c.launched_on and (today - c.launched_on).days >= 7)
    unit = economics(c.unit_price, c.unit_receipt, c.unit_cost)
    tips = []
    info = dict(target=f"{target:.2f}" if target else None, sharedEligible=eligible,
                observation=observation(since, today), economics=unit, tips=tips)
    if c.paused or policy.strategy != STABLE or not policy.started:
        return info, [], target
    first = max(start, policy.started, since or start)
    closed = [r for r in series if first <= r.date <= end and r.date < today]
    spend = sum(r.spend for r in closed)
    budget = sum(r.budget for r in closed)
    sales = sum(r.sales for r in closed)
    info.update(closedDays=len(closed), closedUsage=Decimal(spend) / budget if budget else None,
                closedRoas=Decimal(sales) / spend if spend else None)
    if not target or (since and (today - since).days < 7):
        return info, [], target
    tip = budget_tip(closed, target)
    if tip:
        tips.append(tip)
    if unit and unit["breakEven"] and target > Decimal(unit["upper"]):
        tips.append("目标高于保本参考区间，可能减少竞拍机会，结合预算使用率和曝光复核")
    if unit and not unit["breakEven"]:
        tips.append("单件净利非正，当前售价下没有可用的保本 ROAS")
    if closed and not any(r.orders or r.organic for r in series if r.date <= end):
        tips.append("暂无成交历史，先靠自然单或低价活动积累销量")
    return info, closed, target
