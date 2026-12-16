"""Explicit import from the web demo fixtures, only for development."""
import argparse
import json
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy.orm import Session

from app.config import settings
from app.db import engine
from app.models.inventory import Warehouse
from app.models.operations import Audit, Campaign, Daily, Position, Step, Store, Ticket
from app.models.orders import Order
from app.models.sku import Sku
from app.scope import scope, scoped
from app.services.insights import BRT, refresh


def seed(db, directory):
    if db.scalar(scoped(Store)):
        return False

    def read(name):
        return json.loads((directory / (name + ".json")).read_text(), parse_float=Decimal)

    def insert(model, **values):
        row = model(**scope(), **values)
        db.add(row)
        db.flush()
        return row.id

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
        oid = insert(Order, number=o["id"], sku_id=skus[o["sku"]], warehouse_id=warehouses[o["warehouse"]],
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
        sku, name, group, keyword, term, rating, budget, bid, imp, clicks, cost, orders, organic, visits, paused = data
        cid = insert(Campaign, name=name, sku_id=skus[sku], paused=paused,
                     budget=Decimal(budget)/100, bid=Decimal(bid)/100,
                     targeting=dict(photo=photos[sku], group=group, keyword=keyword, term=term, rating=str(rating)))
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
