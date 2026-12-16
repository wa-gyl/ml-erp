"""Local product projections. Never infer a missing channel identity or a tax code."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException
from sqlalchemy import or_

from app.agents.ncm import FakeNcmProvider
from app.models.inventory import Mapping, Warehouse
from app.models.operations import Campaign, Daily, Position
from app.models.sku import Sku
from app.scope import scope, scoped
from app.services import inventory
from app.services.insights import BRT


def mappings(db):
    skus = {s.id: s for s in db.scalars(scoped(Sku))}
    warehouses = {w.id: w.code for w in db.scalars(scoped(Warehouse).filter_by(kind="wms"))}
    positions = [p for p in db.scalars(scoped(Position).order_by(Position.id))
                 if p.warehouse_id in warehouses and p.sku_id in skus]
    linked = {(m.sku_id, m.warehouse_id): m for m in db.scalars(scoped(Mapping))}
    claims = Counter((p.warehouse_id, p.claimed_unit) for p in positions
                     if p.claimed_unit and (p.sku_id, p.warehouse_id) not in linked)
    bound = {(m.warehouse_id, m.wms_sku) for m in linked.values() if m.enabled is not False}
    sync = inventory.latest(db, "wms")
    rows = []
    for p in positions:
        sku = skus[p.sku_id]
        m = linked.get((p.sku_id, p.warehouse_id))
        active = bool(m and m.enabled is not False)
        ref = (p.warehouse_id, p.claimed_unit)
        conflict = not m and p.claimed_unit and (claims[ref] > 1 or ref in bound or p.claimed_unit != p.source_unit)
        rows.append(dict(id=p.id, sku=sku.sku_code, name=sku.name, warehouse=warehouses[p.warehouse_id],
                         item=m.item if m else p.source_item, variant=m.variant if m else p.source_variant,
                         unit=m.wms_sku if active else None, source=p.source_unit,
                         claimed=p.claimed_unit if conflict else None,
                         state="已配对" if active else "冲突" if conflict else "未映射",
                         synced=sync.created_at if sync and not sync.error and active and
                         (not m.changed_at or m.changed_at <= sync.created_at) else None))
    return rows


def pair_plan(db, pos, sku, warehouse, unit):
    inventory.lock(db)
    if warehouse.kind != "wms":
        raise HTTPException(409, "仅支持海外仓配对")
    m = db.scalar(scoped(Mapping).filter_by(sku_id=sku.id, warehouse_id=warehouse.id).with_for_update())
    active = bool(m and m.enabled is not False)
    if bool(unit) == active:
        raise HTTPException(409, "配对状态已变化，请刷新核对")
    if unit:
        if not pos.source_item or pos.source_variant is None or unit != pos.source_unit:
            raise HTTPException(409, "平台链接或仓库 SKU 与本店来源不符，不能自动配对")
        platform = db.scalar(scoped(Warehouse).filter_by(kind="platform", code="MLB"))
        if not platform:
            raise HTTPException(409, "缺少平台仓")
        taken = scoped(Mapping).where(or_(
            (Mapping.item == pos.source_item) & (Mapping.variant == pos.source_variant),
            (Mapping.warehouse_id == warehouse.id) & (Mapping.wms_sku == unit)))
        if m:
            taken = taken.where(Mapping.id != m.id)
        if db.scalar(taken):
            raise HTTPException(409, "链接或仓库 SKU 已被其他配对占用")
        if not m:
            m = Mapping(**scope(), sku_id=sku.id, warehouse_id=warehouse.id, platform_id=platform.id,
                        item=pos.source_item, variant=pos.source_variant, wms_sku=unit, coverage_days=14)
        elif (m.item, m.variant, m.wms_sku) != (pos.source_item, pos.source_variant, unit):
            raise HTTPException(409, "来源已变化，请人工核对")
    identity = dict(item=m.item, variant=m.variant, warehouse=warehouse.code)
    subject = f"{sku.sku_code} · {warehouse.code} · {m.item} / {m.variant}"
    return m, subject, dict(**identity, wms_sku=m.wms_sku if active else None), dict(**identity, wms_sku=unit)


def tax_plan(sku, command):
    if sku.ncm:
        raise HTTPException(409, "已人工确认，请刷新")
    suggestion = FakeNcmProvider().suggest(sku)
    code = command["ncm"]
    choices = {c["ncm"]: c["desc"] for c in suggestion["candidates"]}
    if code and code not in choices:
        raise HTTPException(422, "仅可选择当前商品的目录候选")
    if not code and sku.ncm_review == "需补参数":
        raise HTTPException(409, "已标记需补参数")
    before = dict(ncm=sku.ncm, ncm_review=sku.ncm_review)
    after = dict(ncm=code, ncm_review="已确认" if code else "需补参数")
    subject = sku.sku_code + " · " + sku.name
    if code:
        subject += " · " + choices[code]
    return sku, subject, before, after


def money(value):
    return str(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def product_report(db, day, search, minimum, maximum):
    if minimum is not None and maximum is not None and minimum > maximum:
        raise HTTPException(422, "最低销量不能高于最高销量")
    if day.toordinal() <= 6:
        raise HTTPException(422, "日期超出日报范围")
    campaigns = {c.id: c for c in db.scalars(scoped(Campaign))}
    days = defaultdict(list)
    for d in db.scalars(scoped(Daily).where(Daily.date.between(day - timedelta(days=6), day))
                        .order_by(Daily.date.desc())):
        if d.campaign_id in campaigns:
            days[campaigns[d.campaign_id].sku_id, d.date].append(d)
    positions = defaultdict(list)
    for p in db.scalars(scoped(Position)):
        if p.source_unit:
            positions[p.sku_id].append(p)
    photos = {c.sku_id: c.targeting.get("photo") for c in campaigns.values()}
    rows = []
    for sku in db.scalars(scoped(Sku).order_by(Sku.id)):
        sources = positions[sku.id]
        p = sources[0] if len(sources) == 1 else None
        item = p.source_item if p else None
        if search.casefold() not in " ".join((sku.sku_code, sku.name, item or "")).casefold():
            continue
        history = []
        for offset in range(7):
            date = day - timedelta(days=offset)
            facts = days[sku.id, date]
            # A campaign total includes organic sales. Do not double-count overlapping campaigns.
            if len(facts) != 1:
                continue
            d = facts[0]
            qty = d.units + d.organic
            history.append(dict(day=date, qty=qty, sales=str(d.total), visits=d.visits,
                                price=money(d.total / qty) if qty else None))
        today = next((x for x in history if x["day"] == day), {})
        qty = today.get("qty")
        if ((minimum is not None and (qty is None or qty < minimum))
                or (maximum is not None and (qty is None or qty > maximum))):
            continue
        rows.append(dict(id=sku.id, sku=sku.sku_code, name=sku.name, item=item,
                         variant=p.source_variant if p else None, state=p.sale_state if p else None,
                         photo=photos.get(sku.id),
                         ncm=sku.ncm, history=history, **today))

    def summary(date):
        facts = [x for r in rows for x in r["history"] if x["day"] == date]
        qty = sum(x["qty"] for x in facts)
        sales = sum((Decimal(x["sales"]) for x in facts), Decimal(0))
        return dict(covered=len(facts), qty=qty if facts else None, sales=money(sales) if facts else None,
                    visits=sum(x["visits"] for x in facts) if facts else None, price=money(sales / qty) if qty else None)

    bands = Counter()
    for r in rows:
        if r.get("price"):
            price = Decimal(r["price"])
            bands[next(label for limit, label in [(50, "低于 50"), (100, "50 – 99.99"), (150, "100 – 149.99"),
                                                   (200, "150 – 199.99"), (Decimal("Infinity"), "200 及以上")]
                       if price < limit)] += 1
    return dict(day=day, rows=rows, count=len(rows), active=sum(r["state"] == "在售" for r in rows),
                current=summary(day), previous=summary(day - timedelta(days=1)), bands=bands)
