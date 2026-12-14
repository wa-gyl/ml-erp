from decimal import Decimal as D, ROUND_HALF_UP
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.services.rates import DELIVERY, PACKING

Money = Annotated[D, Field(ge=0, max_digits=12, decimal_places=2)]
Dimension = Annotated[D, Field(gt=0, max_digits=8, decimal_places=3)]
Box = tuple[Dimension, Dimension, Dimension]
Rate = Annotated[D, Field(ge=0, lt=1, max_digits=7, decimal_places=6)]


class Carton(BaseModel):
    model_config = ConfigDict(extra="forbid")
    package_cm: Box
    carton_cm: Box
    units: int = Field(gt=0, le=1000000)
    usd_per_cbm: Money


class Cost(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purchase_cny: Money
    weight_kg: D = Field(gt=0, max_digits=12, decimal_places=4)
    carton: Carton


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")
    acos: Rate = D("0.15")
    margin: Rate = D("0.15")


def cents(value):
    return value.quantize(D("0.01"), rounding=ROUND_HALF_UP)


def quote(cost: Cost, target: Target, shipping_estimate: D):
    weight = cost.weight_kg
    if weight > DELIVERY[-1][0]:
        raise ValueError("超出尾程表范围")
    row = next(row for row in DELIVERY if row[0] >= weight)
    packing = next(fee for limit, fee in PACKING if limit >= weight) * D("0.80")
    length, width, height = cost.carton.carton_cm
    volume = length * width * height / 1000000 / cost.carton.units
    freight = volume * cost.carton.usd_per_cbm
    fixed = cost.purchase_cny * D("0.80") + freight * D("5.40") + packing
    retained = 1 - D("0.12") - D("0.02") - target.acos
    divisor = retained - target.margin
    if divisor <= 0:
        raise ValueError("目标净利与费用合计必须低于 100%")

    # Initial middle tier followed by at most two corrections.
    fees = (*row[1:], shipping_estimate)
    tier = 1
    for _ in range(3):
        delivery = fees[tier]
        price = cents((fixed + delivery) / divisor)
        actual = 0 if price < 19 else 1 if price < 49 else 2 if price < 79 else 3
        if actual == tier:
            break
        tier = actual
    else:
        raise ValueError("挂牌价与尾程费档位未收敛")

    profit = price * retained - fixed - delivery
    return {
        "volume_m3": volume.normalize(), "freight_usd": cents(freight),
        "packing_brl": cents(packing), "delivery_brl": cents(delivery),
        "fixed_brl": fixed.normalize(), "price_brl": price, "profit_brl": cents(profit),
        "margin_pct": (profit * 100 / price).quantize(D("0.1"), rounding=ROUND_HALF_UP),
        "seller_shipping": tier == 3,
    }
