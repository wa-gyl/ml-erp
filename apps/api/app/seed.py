"""Explicit import from the web demo fixtures, only for development."""
import argparse
import json
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy.orm import Session

from app.config import settings
from app.db import engine
from app.models.inventory import Mapping, Warehouse
from app.models.m1 import SkuCost
from app.models.operations import Audit, Campaign, Daily, Position, Step, Store, Strategy, Ticket
from app.models.orders import Order
from app.services.strategy import COLD
from app.models.sku import Sku
from app.scope import scope, scoped
from app.services.insights import BRT, refresh


def seed(db, directory):
    def read(name):
        return json.loads((directory / (name + ".json")).read_text(), parse_float=Decimal)

    def insert(model, **values):
        row = model(**scope(), **values)
        db.add(row)
        db.flush()
        return row.id

    def import_sources():
        if db.scalar(scoped(Audit).filter_by(action="demo.sources")):
            return False
        skus = {s.sku_code: s.id for s in db.scalars(scoped(Sku))}
        warehouses = {w.code: w.id for w in db.scalars(scoped(Warehouse).filter_by(kind="wms"))}
        links = read("mapping")
        for item in read("stock"):
            wid = warehouses.get(item["warehouse"])
            if not wid:
                continue
            pos = db.scalar(scoped(Position).filter_by(sku_id=skus.get(item["sku"]), warehouse_id=wid))
            if not pos or pos.source_unit:
                continue
            pos.source_unit, pos.sale_state = item["unit"], item["sale"]
            matches = [m for m in links if m["sku"] == item["sku"] and m["source"] == item["warehouse"]]
            if len(matches) == 1:
                link = matches[0]
                pos.source_item, pos.source_variant, pos.claimed_unit = link["listing"], link["variant"], link["unit"]
        insert(Audit, actor="owner", action="demo.sources", subject="stock_position", changes={"source": "fixtures"})
        return True

    def import_local_facts():
        if db.scalar(scoped(Audit).filter_by(action="demo.local")):
            return False
        skus = {s.sku_code: s.id for s in db.scalars(scoped(Sku))}
        for product in read("products"):
            sid = skus.get(product["sku"])
            if sid and not db.scalar(scoped(SkuCost).filter_by(sku_id=sid)):
                insert(SkuCost, sku_id=sid, purchase_cny=product["cost"], weight_kg=product["weight"],
                       carton=dict(package_cm=product["box"], carton_cm=product["carton"][:3],
                                   units=product["carton"][3], usd_per_cbm=1100))
        platform = db.scalar(scoped(Warehouse).filter_by(kind="platform", code="MLB"))
        pid = platform.id if platform else insert(Warehouse, kind="platform", code="MLB")
        links = read("mapping")
        for item in read("stock"):
            w = db.scalar(scoped(Warehouse).filter_by(code=item["warehouse"]))
            if not w:
                continue
            pos = db.scalar(scoped(Position).filter_by(sku_id=skus.get(item["sku"]), warehouse_id=w.id))
            if not pos:
                continue
            pos.capacity, pos.sales_7d = item["capacity"], item["sales"][1]
            matches = [m for m in links if m["source"] == w.code and m["unit"] and m["unit"] == item["unit"]]
            if (w.kind == "wms" and pos.mapped and len(matches) == 1 and matches[0]["sku"] == item["sku"]
                    and not db.scalar(scoped(Mapping).filter_by(sku_id=pos.sku_id, warehouse_id=w.id))):
                link = matches[0]
                pos.platform_quantity = 0  # Empty local platform simulator, never an observed ML balance.
                insert(Mapping, sku_id=pos.sku_id, platform_id=pid, warehouse_id=w.id,
                       item=link["listing"], variant=link["variant"], wms_sku=link["unit"], coverage_days=14)
        insert(Audit, actor="owner", action="demo.local", subject="HLSBRASIL", changes={"source": "fixtures"})
        return True

    if db.scalar(scoped(Store)):
        # Upgrade only confirmed fixture links in older local demo stores. Never infer a strategy.
        if not db.scalar(scoped(Audit).filter_by(action="demo.seed")):
            return False
        codes = {s.id: s.sku_code for s in db.scalars(scoped(Sku))}
        links = read("mapping")
        known = {(r[0], r[1]) for r in read("ads")}
        added = {}
        for c in db.scalars(scoped(Campaign).filter_by(listing=None)):
            code = codes[c.sku_id]
            matches = {m["listing"] for m in links if m["sku"] == code and m["listing"]}
            if (code, c.name) in known and len(matches) == 1:
                c.listing = added[c.name] = matches.pop()
        if added:
            insert(Audit, actor="owner", action="demo.links", subject="ad_campaign", changes=added)
            refresh(db)
        upgraded = import_local_facts()
        return import_sources() or upgraded or bool(added)

    now = datetime.now(BRT)
    insert(Store, name="HLSBRASIL", site="MLB", currency="BRL")
    skus, photos = {}, {}
    for item in read("products"):
        code = item["sku"]
        photos[code] = item["photo"]
        existing = db.scalar(scoped(Sku).filter_by(sku_code=code))
        skus[code] = existing.id if existing else insert(Sku, sku_code=code, name=item["name"])

    links = read("mapping")
    warehouses = {}
    for item in read("stock"):
        name = item["warehouse"]
        if name not in warehouses:
            kind = "own" if name.endswith("自有仓") else "wms"
            existing = db.scalar(scoped(Warehouse).filter_by(code=name, kind=kind))
            warehouses[name] = existing.id if existing else insert(Warehouse, code=name, kind=kind)
        matches = [m for m in links if m["source"] == name and m["unit"] == item["unit"]]
        insert(Position, sku_id=skus[item["sku"]], warehouse_id=warehouses[name],
               mapped=len(matches) == 1 and matches[0]["sku"] == item["sku"],
               available=item["available"], transit=item["transit"], safety=max(item["sales"][1]*2, 3))

    order_ids, prices = {}, {}
    for o in read("orders"):
        prices.setdefault(o["sku"], Decimal(o["price"]))
        paid = now - timedelta(minutes=o["paid"], days=45 if o["queue"] == 5 else 0)
        work = dict(ordered=int((paid-timedelta(minutes=5)).timestamp()*1000),
                    paidAt=int(paid.timestamp()*1000), tag=o["tag"], channel="网点" if o["agency"] else "直送")
        oid = insert(Order, shipping_work=work, number=o["id"], sku_id=skus[o["sku"]], warehouse_id=warehouses[o["warehouse"]],
                     price=o["price"], qty=o["qty"], queue=o["queue"], buyer=o["name"], city=o["city"],
                     variant=o["variant"], address_missing=o["addressMissing"], task=o.get("task"),
                     deadline=now+timedelta(seconds=o["deadline"]), shipping_service=o["logistics"],
                     allowed_at=now+timedelta(days=1) if o["tag"] == "Buffering" else None,
                     invoice_status="已开票" if o["invoiced"] else "未开票", failure=o["failure"],
                     label_status="已打印" if o["printed"] else "已取面单" if o.get("label") else None)
        order_ids[o["id"]] = oid
        insert(Step, order_id=oid, queue=o["queue"], action=o["failure"] or "导入当前节点",
               failed=bool(o["failure"]))
    for t in read("support")["cases"]:
        insert(Ticket, order_id=order_ids[t["id"]], state=t["state"], category=t["type"],
               message=t["text"], translation=t["request"])

    # Same calendar-day series as apps/web/lib/ads.ts, 30 days plus the prior period.
    for i, data in enumerate(read("ads")):
        sku, name, group, keyword, term, rating, budget, bid, imp, clicks, cost, orders, organic, visits, paused, mode, target = data
        listings = {m["listing"] for m in links if m["sku"] == sku}
        cid = insert(Campaign, name=name, listing=next(iter(listings)) if len(listings) == 1 else None, sku_id=skus[sku], paused=paused,
                     launched_on=now.date()-timedelta(days=4 if mode == COLD else 59),
                     target_metric="ROAS" if target else None, target_value=target,
                     budget=Decimal(budget)/100, bid=Decimal(bid)/100,
                     targeting=dict(photo=photos[sku], group=group, keyword=keyword, term=term, rating=str(rating)))
        insert(Strategy, level="SKU", ref=str(skus[sku]), strategy=mode,
               started=now.date()-timedelta(days=4 if mode == COLD else 59),
               **(dict(watch_days=14, loss_limit=300, ctr_floor=Decimal("0.80"), cvr_floor=3, goal_orders=10, goal_reviews=3) if mode == COLD else {}))
        for offset in range(60):
            date = now.date() - timedelta(days=offset)
            serial = date.toordinal() - 719163
            d = (serial * 5 + i * 3) % 13
            old = serial // 7 % 2 == 0
            count = max(0, orders + d % 5 - 2 + int(old)) if orders else 0
            units = count + int(count > 0 and d % 3 == 0)
            natural = organic + d % 4
            db.add(Daily(**scope(), campaign_id=cid, date=date, impressions=imp+47*d-230*old,
                         clicks=clicks+2*d-5*old, spend=Decimal(cost+51*d-300*old)/100,
                         orders=count, units=units, organic=natural, visits=visits+d*4,
                         sales=prices[sku]*units, total=prices[sku]*(units+natural), budget=Decimal(budget)/100))
    import_local_facts()
    import_sources()
    insert(Audit, actor="owner", action="demo.seed", subject="HLSBRASIL", changes={"days": 60})
    refresh(db)
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--approve", action="store_true", required=True)
    parser.add_argument("--directory", type=Path, default=Path("/app/demo"))
    args = parser.parse_args()
    if settings.APP_ENV != "development":
        raise SystemExit("演示种子仅限 development")
    with Session(engine) as db, db.begin():
        print("seeded" if seed(db, args.directory) else "already seeded")
