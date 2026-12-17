"""Seller view of scoped local facts. Ad monetary values are integer centavos."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from math import ceil
from decimal import Decimal

from app.models.inventory import Warehouse
from app.services.inventory import MINUTES, latest
from app.models.operations import Campaign, Daily, OperationApproval, Position, Step, Store, Ticket
from app.models.orders import Order
from app.models.sku import Sku
from app.scope import scoped
from app.services.insights import BRT, NEXT, URGENT_MINUTES, ad_summary, current, campaign_label


def review_value(action, data):
    if "target_metric" in data:
        return f"{data['target_metric']} {data['target_value']}" if data['target_metric'] else "未设置"
    if "bid" in data or "budget" in data:
        return "R$ " + str(data.get("bid", data.get("budget")))
    if "targeting" in data:
        key = {"改主图": "photo", "补货": "restock", "改标题": "name", "改售价": "price"}[action]
        value = data["targeting"].get(key)
        if key == "price" and value is not None:
            return f"R$ {value / 100:.2f}"
        return str(value) if value is not None else "未设置"
    return "已暂停" if data["paused"] else "在投"


def metrics(rows):
    keys = "impressions clicks spend orders sales organic units total budget visits".split()
    totals = {key: sum(r[key] for r in rows) for key in keys}
    totals["listingOrders"] = sum(r["listingOrders"] for r in rows)
    for key, numerator, denominator in (
        ("ctr", "clicks", "impressions"), ("cpc", "spend", "clicks"),
        ("conversion", "orders", "clicks"), ("acos", "spend", "sales"),
        ("roas", "sales", "spend"), ("cpa", "spend", "orders"),
        ("tacos", "spend", "total"), ("usage", "spend", "budget"),
        ("listing", "listingOrders", "visits"),
    ):
        totals[key] = Decimal(totals[numerator]) / totals[denominator] if totals[denominator] else None
    del totals["listingOrders"]
    return totals


def report(rows, selected, configs, days):
    today = metrics(selected)
    previous = metrics(rows[:len(rows)-len(selected)])
    complete = len(rows) - len(selected) == len(configs) * days
    diff = {k: (Decimal(v) - previous[k]) / previous[k] if complete and previous[k] and v is not None else None
            for k, v in today.items()}
    grouped = defaultdict(list)
    by_campaign = defaultdict(list)
    for r in selected:
        grouped[r["date"]].append(r)
        by_campaign[r["dbId"]].append(r)
    for c in configs:
        c["metrics"] = metrics(by_campaign[c["dbId"]])
    return dict(current=today, previous=previous, diff=diff, complete=complete,
                daily=[dict(date=day, **metrics(items)) for day, items in grouped.items()])


def workspace(db, days, end):
    store = db.scalar(scoped(Store).with_for_update(read=True))
    now = datetime.now(BRT)
    end = end or now.date()
    stages = {}
    findings = current(db, days, end, now, stages)
    skus = {s.id: s for s in db.scalars(scoped(Sku))}
    warehouses = {w.id: w.code for w in db.scalars(scoped(Warehouse))}
    positions = {(p.sku_id, p.warehouse_id): p for p in db.scalars(scoped(Position))}
    stock = [dict(sku=skus[s].sku_code, warehouse=warehouses[w], available=p.available, mapped=p.mapped)
             for (s, w), p in positions.items()]
    steps = defaultdict(list)
    for step in db.scalars(scoped(Step).order_by(Step.id)):
        steps[step.order_id].append(dict(action=step.action, failed=step.failed,
                                         at=step.created_at.astimezone(BRT).strftime("%Y-%m-%d %H:%M")))
    tickets = list(db.scalars(scoped(Ticket)))
    jobs, prices = [], {}
    for o in db.scalars(scoped(Order).where(Order.number.is_not(None)).order_by(Order.id)):
        prices.setdefault(o.sku_id, int(o.price * 100))
        pos = positions.get((o.sku_id, o.warehouse_id))
        facts = [f for f in findings if f.objectType == "订单" and f.object == o.number]
        codes = {f.reasonCode for f in facts}
        urgent = "ORDER_EXPIRING_OR_OVERDUE" in codes
        buffering = "BUFFERING_BLOCKED" in codes
        short = "STOCK_SHORT" in codes
        minutes = ceil((o.deadline - now).total_seconds() / 60)
        button = "打单" if o.queue == 3 and o.label_status else NEXT[o.queue]
        ticket = next((t for t in tickets if t.order_id == o.id), None)
        jobs.append(dict(
            id=o.number, dbId=o.id, work=o.shipping_work or {}, invoiceState=o.invoice_status,
            printState=o.label_status, sku=skus[o.sku_id].sku_code, itemName=skus[o.sku_id].name,
            queue=o.queue, qty=o.qty, price=float(o.price), warehouse=warehouses[o.warehouse_id],
            name=o.buyer, city=o.city, variant=o.variant, addressMissing=o.address_missing, street=o.street,
            logistics=o.shipping_service, label=bool(o.label_status), printed=o.label_status == "已打印",
            invoiced=o.invoice_status == "已开票", task=o.task, failure=o.failure, steps=steps[o.id],
            ticket=dict(type=ticket.category, request=ticket.translation, state=ticket.state) if ticket else None,
            available=pos.available if pos else 0, mapped=bool(pos and pos.mapped), minutes=minutes,
            deadlineAt=int(o.deadline.timestamp()*1000), allowed=int(o.allowed_at.timestamp()*1000) if o.allowed_at else None,
            urgent=urgent, buffering=buffering, short=short, findings=facts, priority=-minutes,
            button=facts[0].suggestedAction[0].button if facts else button,
            reason=next((f.message for f in facts if f.reasonCode != "ORDER_EXPIRING_OR_OVERDUE"), ""),
            flags=[o.deadline.astimezone(BRT).date() == now.date(), urgent and minutes > 0, urgent and minutes <= 0,
                   buffering, short, "INVOICE_FAILED" in codes, "PUSH_FAILED" in codes]))
    jobs.sort(key=lambda j: j["deadlineAt"])
    configs, rows, history = [], [], []
    campaigns = {c.id: c for c in db.scalars(scoped(Campaign).order_by(Campaign.id))}
    for c in campaigns.values():
        t = c.targeting
        available = sum(p.available for p in positions.values() if p.sku_id == c.sku_id)
        stage = stages[c.id]
        configs.append(dict(productAds=stage.pop("productAds"), available=available,
                            strategy=stage["policy"].strategy, stage=stage, dbId=c.id,
                            sku=skus[c.sku_id].sku_code, campaign=campaign_label(c),
                            paused=c.paused, budget=int(c.budget*100), bid=int(c.bid*100),
                            price=t.get("price", prices.get(c.sku_id)), name=t.get("name", skus[c.sku_id].name),
                            listing=c.listing, rating=float(t["rating"]) if t.get("rating") else None,
                            photo=t.get("photo"), restock=t.get("restock", 0)))
    period = scoped(Daily).where(Daily.date.between(end - timedelta(days=2*days-1), end))
    for d in db.scalars(period.order_by(Daily.date, Daily.campaign_id)):
        rows.append(dict(date=d.date, acos=d.spend/d.sales if d.sales else None, sku=skus[campaigns[d.campaign_id].sku_id].sku_code, dbId=d.campaign_id,
                         impressions=d.impressions, clicks=d.clicks, orders=d.orders, units=d.units,
                         organic=d.organic, visits=d.visits, listingOrders=d.orders+d.organic,
                         spend=int(d.spend*100), sales=int(d.sales*100), total=int(d.total*100), budget=int(d.budget*100)))
    approved = scoped(OperationApproval).filter_by(kind="campaign", status="approved")
    for a in db.scalars(approved.order_by(OperationApproval.decided_at.desc())):
        if a.action == "否词":
            continue
        history.append(dict(sku=skus[campaigns[a.key].sku_id].sku_code, dbId=a.key, action=a.action,
                            value=a.command.get("value", ""), time=int(a.decided_at.timestamp()*1000),
                            before=review_value(a.action, a.before), after=review_value(a.action, a.after)))
    selected = [r for r in rows if r["date"] > end - timedelta(days=days)]
    modes = {campaign_label(c): stages[c.id]["policy"].strategy for c in campaigns.values()}
    alerts = {}
    for f in findings:
        if f.objectType == "活动" and f.severity != "info":
            alerts.setdefault(f.object, f)
    todos = list(alerts.values())
    counts = Counter(modes[t.object] for t in todos)
    return dict(report=report(rows, selected, configs, days), asOf=now.date(), adCount=len(todos),
                adConclusion=ad_summary(selected, findings, modes), adTodos=todos,
                adHint=" · ".join(f"{name} {n}" for name, n in counts.items()),
                urgentMinutes=URGENT_MINUTES, store=store.name if store else None, now=int(now.timestamp()*1000), end=end,
                jobs=jobs, configs=configs, rows=rows, stock=stock, findings=findings, history=history,
                late=sum(t.state == "超时" for t in tickets),
                syncFailures=sum(bool(log and log.failures) for log in (latest(db, s) for s in MINUTES)))
