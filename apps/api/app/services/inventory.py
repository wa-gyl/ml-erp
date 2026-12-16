from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.external_ops import ExternalOp
from app.models.inventory import (
    Approval,
    Balance,
    Listing,
    Mapping,
    StockOp,
    Sync,
    Target,
    Warehouse,
)
from app.models.sku import Sku
from app.scope import scope, scoped
from integrations.inventory.base import (
    InventoryError,
    PlatformMCP,
    PlatformStock,
    WarehouseMCP,
)

MINUTES = {"platform": 10, "wms": 5}


@dataclass
class Sources:
    platform: PlatformMCP | None = None
    wms: WarehouseMCP | None = None


class ExecutionFailure(HTTPException):
    """An attempted inventory operation whose failure must be audited."""


def stock_limit(available, capacity, safety):
    return min(available - safety, capacity)


def low_threshold(position):
    return max(2, position.safety)


def merge(available, capacity, sales_7d, coverage_days, minimum=3):
    safety = max(
        int((Decimal(sales_7d) * coverage_days / 7).quantize(Decimal(1), rounding=ROUND_HALF_UP)),
        minimum,
    )
    ceiling = stock_limit(available, capacity, safety)
    return safety, ceiling, max(0, ceiling)


def lock(db):
    db.execute(select(func.pg_advisory_xact_lock(-scope()["tenant_id"], scope()["store_id"])))


def latest(db, source):
    return db.scalar(scoped(Sync).filter_by(source=source).order_by(Sync.id.desc()).limit(1))


def snapshots(db, logs):
    def rows(source, model):
        log = logs[source]
        if not log or log.error:
            return []
        return db.scalars(scoped(model).filter_by(sync_id=log.id)).all()

    listings = {(r.depot, r.item, r.variant): r for r in rows("platform", Listing)}
    balances = {(r.depot, r.wms_sku): r for r in rows("wms", Balance)}
    return listings, balances


def matches(db, logs):
    listings, balances = snapshots(db, logs)
    stores = {w.id: w for w in db.scalars(scoped(Warehouse))}
    skus = {s.id: s.sku_code for s in db.scalars(scoped(Sku))}
    unmatched = skus.copy()
    for m in db.scalars(scoped(Mapping).where(Mapping.enabled.is_not(False))):
        a, b = stores.get(m.platform_id), stores.get(m.warehouse_id)
        if not a or not b or a.kind != "platform" or b.kind != "wms" or m.sku_id not in skus:
            yield None, None, None, f"#{m.id}"
            continue
        listing = listings.pop((a.code, m.item, m.variant), None)
        balance = balances.pop((b.code, m.wms_sku), None)
        if m.changed_at:
            if listing and logs["platform"].created_at < m.changed_at:
                listing = None
            if balance and logs["wms"].created_at < m.changed_at:
                balance = None
        unmatched.pop(m.sku_id, None)
        yield m, listing, balance, skus[m.sku_id]
    for listing in listings.values():
        yield None, listing, None, "—"
    for balance in balances.values():
        yield None, None, balance, "—"
    for sku in unmatched.values():
        yield None, None, None, sku


def sync(db: Session, sources: Sources, source: str, *, commit=True):
    client = sources.platform if source == "platform" else sources.wms
    lock(db)
    previous = latest(db, source)
    op = ExternalOp(
        **scope(),
        provider=source,
        op_type="inventory.read",
        idempotency_key="read:" + uuid4().hex,
        payload={},
        attempts=1,
    )
    log = Sync(**scope(), source=source)
    db.add_all([op, log])
    db.flush()
    try:
        if not client:
            raise InventoryError("NOT_CONNECTED")
        data = client.read()
        keys = [
            (r.depot, r.item, r.variant) if source == "platform" else (r.depot, r.wms_sku) for r in data
        ]
        if len(keys) != len(set(keys)):
            raise InventoryError("DUPLICATE_STOCK")
    except InventoryError as error:
        log.error = op.last_error = str(error)
        log.failures = (previous.failures if previous else 0) + 1
        op.status = "failed"
        db.commit() if commit else db.flush()
        reason = "库存源未接入" if not client else f"库存同步失败 · {error}"
        raise ExecutionFailure(503, reason) from None

    model = Listing if source == "platform" else Balance
    db.add_all(model(**scope(), sync_id=log.id, **row.model_dump()) for row in data)
    op.status = "done"
    logs = {s: latest(db, s) for s in MINUTES}
    for mapping, a, b, _ in matches(db, logs):
        if not mapping or not a or not b or not a.active:
            continue
        safety, ceiling, target = merge(
            b.available, a.capacity, a.sales_7d, mapping.coverage_days, mapping.minimum
        )
        db.add(
            Target(
                **scope(),
                mapping_id=mapping.id,
                listing_id=a.id,
                balance_id=b.id,
                safety=safety,
                ceiling=ceiling,
                target=target,
            )
        )
    db.commit() if commit else db.flush()
    return {"count": len(data)}


def expired(logs):
    now = datetime.now(timezone.utc)
    return any(
        not log or log.error or now - log.created_at > timedelta(minutes=MINUTES[s])
        for s, log in logs.items()
    )


def dashboard(db, sources):
    logs = {s: latest(db, s) for s in MINUTES}
    stale = expired(logs)
    info = {
        s: {
            "connected": getattr(sources, s) is not None,
            "minutes": MINUTES[s],
            "time": log.created_at if log else None,
            "failures": log.failures if log else 0,
            "error": log.error if log else None,
        }
        for s, log in logs.items()
    }
    targets = {}
    if all(logs.values()):
        current = scoped(Target).where(
            Target.listing_id.in_(
                scoped(Listing).filter_by(sync_id=logs["platform"].id).with_only_columns(Listing.id)
            ),
            Target.balance_id.in_(
                scoped(Balance).filter_by(sync_id=logs["wms"].id).with_only_columns(Balance.id)
            ),
        )
        targets = {(t.mapping_id, t.listing_id, t.balance_id): t for t in db.scalars(current)}
    recent = (
        scoped(StockOp)
        .join(Target)
        .add_columns(Target.mapping_id, Target.listing_id, Target.target)
        .where(Target.tenant_id == StockOp.tenant_id, Target.store_id == StockOp.store_id)
        .distinct(Target.mapping_id)
        .order_by(Target.mapping_id, StockOp.id.desc())
    )
    operations = {mid: (op, listing_id, value) for op, mid, listing_id, value in db.execute(recent)}
    rows = []
    for mapping, a, b, sku in matches(db, logs):
        issues = []
        target = None
        waiting = mapping and mapping.changed_at and any(
            not log or log.created_at < mapping.changed_at for log in logs.values())
        if waiting:
            issues.append("配对已变更，请同步双源")
        elif not mapping or (not b and logs["wms"] and not logs["wms"].error):
            issues.append("未映射")
        if (a and not a.active) or (
            not waiting and mapping and not a and logs["platform"] and not logs["platform"].error
        ):
            issues.append("链接失效")
        if mapping and a and b and a.active:
            target = targets.get((mapping.id, a.id, b.id))
        if target and a.quantity > target.target:
            issues.append("疑似超卖")
        manual = bool(target and a.manual and a.quantity != target.target)
        last, sent_listing, sent_value = operations.get(
            mapping.id if mapping else None, (None, None, None)
        )
        mismatch = (
            last
            and last.status == "done"
            and a
            and a.id != sent_listing
            and not a.manual
            and a.quantity != sent_value
        )
        if mismatch or (last and last.status in ("dead", "unverified")):
            issues.append("推送未生效")
        if last and last.status == "dead":
            issues.append("连续失败3次")
        if last and last.status == "invalid" and a and a.id == sent_listing and a.active:
            issues.append("链接失效")
        if last and last.status == "changed" and target and a.quantity != target.target:
            manual = True
        if manual:
            issues.append("人工改动待确认")
        ready = bool(
            target
            and not stale
            and a.quantity != target.target
            and sources.platform
            and sources.wms
            and not (last and last.target_id == target.id)
        )
        rows.append(
            dict(
                sku=sku,
                item=a.item if a else None,
                variant=a.variant if a else None,
                wms_sku=b.wms_sku if b else None,
                quantity=a.quantity if a else None,
                available=b.available if b else None,
                transit=b.transit if b else None,
                safety=target.safety if target else None,
                target=target.target if target else None,
                target_id=target.id if ready else None,
                manual=manual,
                issues=issues,
            )
        )
    dead = db.scalars(scoped(StockOp).filter_by(status="dead").order_by(StockOp.id.desc()).limit(50))
    return {
        "sources": info,
        "rows": rows,
        "stale": stale,
        "own": [w.code for w in db.scalars(scoped(Warehouse).filter_by(kind="own"))],
        "dead": [{"time": op.created_at, "trace_id": op.trace_id} for op in dead],
    }


def validate_target(db, target):
    logs = {s: latest(db, s) for s in MINUTES}
    if expired(logs):
        raise HTTPException(409, "库存已过期，请重新同步")
    mapping = db.scalar(
        scoped(Mapping).filter_by(id=target.mapping_id).execution_options(populate_existing=True)
    )
    listing = db.scalar(scoped(Listing).filter_by(id=target.listing_id, sync_id=logs["platform"].id))
    balance = db.scalar(scoped(Balance).filter_by(id=target.balance_id, sync_id=logs["wms"].id))
    if (
        not mapping
        or mapping.enabled is False
        or (mapping.changed_at and any(log.created_at < mapping.changed_at for log in logs.values()))
        or not listing
        or not balance
        or not listing.active
        or listing.quantity == target.target
    ):
        raise HTTPException(409, "库存快照已变化，请重新审批")
    platform = db.scalar(
        scoped(Warehouse).filter_by(id=mapping.platform_id, kind="platform", code=listing.depot)
    )
    wms = db.scalar(
        scoped(Warehouse).filter_by(id=mapping.warehouse_id, kind="wms", code=balance.depot)
    )
    sku = db.scalar(scoped(Sku).filter_by(id=mapping.sku_id))
    if not (
        platform
        and wms
        and sku
        and listing.item == mapping.item
        and listing.variant == mapping.variant
        and balance.wms_sku == mapping.wms_sku
    ):
        raise HTTPException(409, "未映射")
    expected = merge(
        balance.available, listing.capacity, listing.sales_7d, mapping.coverage_days, mapping.minimum
    )
    if (target.safety, target.ceiling, target.target) != expected:
        raise HTTPException(409, "库存规则已变化，请重新同步")
    return mapping, PlatformStock.model_validate(listing, from_attributes=True)


def push_key(mapping, target):
    day = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    return f"{mapping.tenant_id}:{mapping.sku_id}:{mapping.warehouse_id}:{target.target}:{day}"


def approve(db, sources, target_id, manual_confirmed, user):
    lock(db)
    if not sources.platform or not sources.wms:
        raise HTTPException(503, "库存源未接入")
    target = db.scalar(scoped(Target).filter_by(id=target_id))
    if not target:
        raise HTTPException(404, "找不到库存目标")
    mapping, dto = validate_target(db, target)
    if dto.manual and not manual_confirmed:
        raise HTTPException(409, "平台库存已人工修改，需要再次确认")
    key = push_key(mapping, target)
    previous = db.scalar(scoped(StockOp).filter_by(key=key))
    if previous:
        return {"status": previous.status, "key": key}
    out = ExternalOp(
        **scope(),
        provider="ml",
        op_type="inventory.write",
        idempotency_key=key,
        payload={"target_id": target_id},
        attempts=0,
        status="pending",
    )
    db.add(out)
    db.flush()
    op = StockOp(**scope(), key=key, target_id=target_id, status="pending")
    db.add(op)
    db.flush()
    db.add(Approval(**scope(), stock_op_id=op.id, approved_by=user, manual_confirmed=manual_confirmed))
    db.flush()

    for attempt in range(1, 5):
        lock(db)
        try:
            validate_target(db, target)
        except HTTPException:
            op.status = out.status = "changed"
            db.flush()
            raise
        out.attempts = attempt
        try:
            observed = sources.platform.write(dto, target.target, key)
        except InventoryError as exc:
            out.last_error = str(exc)
            if str(exc) in ("CHANGED", "INVALID_LINK"):
                op.status = out.status = "invalid" if str(exc) == "INVALID_LINK" else "changed"
                db.flush()
                raise ExecutionFailure(409, "链接或平台库存已变化，请重新同步并确认") from None
            if attempt < 4:
                db.flush()
                continue
            op.status = out.status = "dead"
            op.trace_id = uuid4().hex
            db.flush()
            raise ExecutionFailure(502, "库存推送失败，已进入死信", headers={"X-Trace-Id": op.trace_id})
        out.last_error = None
        op.status = out.status = "done" if observed == target.target else "unverified"
        db.flush()
        if op.status == "unverified":
            raise ExecutionFailure(502, "推送未生效，请重新同步")
        return {"status": op.status, "key": key}


def local_sources(db):
    """Local snapshots only. Unmatched positions never acquire a synthetic mapping."""
    from app.models.operations import Position
    from integrations.inventory.base import WarehouseStock
    from integrations.inventory.fake import FakeInventoryMCP, FakeWarehouseMCP

    warehouses = {w.id: w.code for w in db.scalars(scoped(Warehouse))}
    positions = {(p.sku_id, p.warehouse_id): p for p in db.scalars(scoped(Position))}
    platform, wms = [], []
    for m in db.scalars(scoped(Mapping).where(Mapping.enabled.is_not(False))):
        p = positions.get((m.sku_id, m.warehouse_id))
        if not p or not p.mapped or m.platform_id not in warehouses or m.warehouse_id not in warehouses:
            continue
        wms.append(WarehouseStock(depot=warehouses[m.warehouse_id], wms_sku=m.wms_sku,
                                  available=p.available, transit=p.transit))
        if None not in (p.capacity, p.sales_7d, p.platform_quantity):
            platform.append(PlatformStock(depot=warehouses[m.platform_id], item=m.item, variant=m.variant,
                                          quantity=p.platform_quantity, capacity=p.capacity, sales_7d=p.sales_7d,
                                          active=True, manual=False, revision=str(p.id)))
    return Sources(FakeInventoryMCP(platform), FakeWarehouseMCP(wms))
