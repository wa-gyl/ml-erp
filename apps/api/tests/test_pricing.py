from decimal import Decimal as D

import pytest

from app.services.pricing import Cost, Target, quote


def sample(weight="0.35", purchase="15.00"):
    return Cost(purchase_cny=purchase, weight_kg=weight, carton={
        "package_cm": [22, 12, 6], "carton_cm": [45, 40, 36], "units": 24,
        "usd_per_cbm": "1100",
    })


@pytest.mark.parametrize("weight,fee,price,profit", [
    ("0.30", "8.15", "71.05", "10.66"),
    ("0.35", "8.25", "71.23", "10.69"),
])
def test_operating_sheet(weight, fee, price, profit):
    assert quote(sample(weight), Target(), D("8")) == {
        "volume_m3": D("0.0027"), "freight_usd": D("2.97"), "packing_brl": D("3.60"),
        "delivery_brl": D(fee), "fixed_brl": D("31.638"), "price_brl": D(price),
        "profit_brl": D(profit), "margin_pct": D("15.0"), "seller_shipping": False,
    }


def test_weight_limits_and_shipping():
    for weight, packing in [("0.01", "3.60"), ("1", "3.60"), ("1.0001", "4.40"),
                            ("25", "20.00")]:
        result = quote(sample(weight), Target(), D("8"))
        assert result["packing_brl"] == D(packing)
    with pytest.raises(ValueError, match="超出尾程表范围"):
        quote(sample("25.0001"), Target(), D("8"))
    with pytest.raises(ValueError, match="未收敛"):
        quote(sample(purchase="20.50"), Target(), D("8"))
    with pytest.raises(ValueError, match="100%"):
        quote(sample(), Target(acos="0.71"), D("8"))


@pytest.mark.parametrize("purchase,price,fee", [
    ("0", "17.05", "5.95"), ("0.12", "19.01", "6.95"),
    ("21.11", "51.32", "8.25"), ("40.80", "79.00", "8.00"),
])
def test_final_price_tiers(purchase, price, fee):
    cost = sample(purchase=purchase)
    cost.carton.usd_per_cbm = D(0)
    result = quote(cost, Target(), D("8"))
    assert result["price_brl"] == D(price)
    assert result["delivery_brl"] == D(fee)
