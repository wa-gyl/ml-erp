from datetime import date, timedelta
from decimal import Decimal
from types import SimpleNamespace

from app.services.insights import advertising
from app.services.product_ads import objective, economics, budget_tip, diagnostics
from app.services.strategy import Policy, COLD, STABLE, cold_alerts

TODAY = date(2026, 12, 16)


def day(age, spend=100, sales=400, early=True):
    return SimpleNamespace(date=TODAY-timedelta(days=age), spend=Decimal(spend),
                           sales=Decimal(sales), budget=100, exhausted_early=early, orders=1, organic=1, clicks=25, impressions=1000)


def evaluate(age=10, changed=None, mode=STABLE, target=4):
    c = SimpleNamespace(target_metric="ROAS" if target else None, target_value=target,
                        unit_price=None, unit_receipt=None, unit_cost=None, paused=False,
                        launched_on=TODAY-timedelta(days=age),
                        adjusted_on=TODAY-timedelta(days=changed) if changed is not None else None)
    start = TODAY-timedelta(days=30)
    return diagnostics(c, Policy(strategy=mode, started=start), [day(2), day(1)], start, TODAY, TODAY)


def test_explicit_target_and_legacy_conversion():
    assert objective("ACOS", 25) == objective("ROAS", 4) == 4
    assert objective(None, None) is None
    assert not list(advertising("legacy", 1000, 2000, 1, 10000, 30, 2000))
    assert not list(advertising("equal", 1000, 4000, 1, 10000, 100, 2000, 4))
    f, = advertising("below", 1000, 3999, 1, 10000, 100, 2000, 4)
    assert f.reasonCode == "ROAS_BELOW_TARGET" and f.evidence[0].benchmark == 4
    assert evaluate(target=None)[1:] == ([], None)
    assert evaluate(mode=COLD)[1] == [] and not evaluate(mode=COLD)[0]["tips"]


def test_budget_only_suggests_with_consecutive_early_exhaustion():
    assert "增加" in budget_tip([day(2), day(1)], 4)
    for a in [day(3), day(2, early=None), day(2, early=False), day(2, sales=399)]:
        assert budget_tip([a, day(1)], 4) is None
    assert not budget_tip([day(1)], 4)
    assert not budget_tip([day(2, 80, early=False), day(1, 80)], 4)
    text = budget_tip([day(2, 79), day(1, 80)], 4)
    assert all(word in text for word in ("80%", "在投商品", "库存", "价格", "目标 ROAS"))


def test_observation_and_shared_eligibility_are_independent():
    for n in (0, 2, 3, 4, 6, 7):
        info, rows, _ = evaluate(age=n)
        assert info["sharedEligible"] == (n >= 7)
        assert bool(rows) == bool(info["tips"]) == (n >= 7)
        assert ("观察中" if n < 3 else "可初看" if n < 7 else "已满") in info["observation"]
    info, rows, _ = evaluate(age=35, changed=4)
    assert info["sharedEligible"] and not rows and not info["tips"]


def test_break_even_never_estimates_fees():
    assert economics(100, None, 40) is None
    assert economics(100, 40, 40)["breakEven"] is None
    result = economics(Decimal(100), Decimal(75), Decimal(50))
    assert result == dict(profit="25.00", margin="25.00%", breakEven="4.00", lower="4.30", upper="4.50")


def test_cold_budget_carries_forward():
    p = Policy(strategy=COLD, started=TODAY-timedelta(days=2))
    state = dict(elapsed=3, orders=1, loss=None)
    def codes(rows):
        return [x[0] for x in cold_alerts(p, rows, state, False, 0)]
    assert not codes([day(1, 125)])
    assert not codes([day(2, 75), day(1, 125), day(0, 500)])
    assert codes([day(2, 76), day(1, 125)]) == ["OVER_BUDGET"]
