from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import mapped_column as col

from app.db import Base
from app.scope import StoreScope


class Row(StoreScope):
    id = col(BigInteger, primary_key=True)
    created_at = col(DateTime(timezone=True), nullable=False, server_default=func.now())


def unique(*keys):
    return UniqueConstraint("tenant_id", "store_id", *keys)


class Warehouse(Row, Base):
    __tablename__ = "warehouse"
    kind = col(Text, nullable=False)
    code = col(Text, nullable=False)
    __table_args__ = (unique("kind", "code"), CheckConstraint("kind IN ('platform','wms','own')"))


class Mapping(Row, Base):
    __tablename__ = "sku_mapping"
    enabled = col(Boolean)
    changed_at = col(DateTime(timezone=True))
    sku_id = col(ForeignKey("sku.id"), nullable=False)
    platform_id = col(ForeignKey("warehouse.id"), nullable=False)
    warehouse_id = col(ForeignKey("warehouse.id"), nullable=False)
    item = col(Text, nullable=False)
    variant = col(Text, nullable=False)
    wms_sku = col(Text, nullable=False)
    coverage_days = col(Integer, nullable=False)
    minimum = col(Integer, nullable=False, server_default="3")
    __table_args__ = (
        unique("item", "variant"),
        unique("warehouse_id", "wms_sku"),
        unique("sku_id", "warehouse_id"),
        CheckConstraint("coverage_days >= 0 AND minimum >= 0"),
    )


class Sync(Row, Base):
    __tablename__ = "stock_sync_log"
    source = col(Text, nullable=False)
    error = col(Text)
    failures = col(Integer, nullable=False, server_default="0")


class Listing(Row, Base):
    __tablename__ = "listing_stock"
    sync_id = col(ForeignKey("stock_sync_log.id"), nullable=False)
    depot = col(Text, nullable=False)
    item = col(Text, nullable=False)
    variant = col(Text, nullable=False)
    quantity = col(Integer, nullable=False)
    capacity = col(Integer, nullable=False)
    sales_7d = col(Integer, nullable=False)
    active = col(Boolean, nullable=False)
    manual = col(Boolean, nullable=False)
    revision = col(Text, nullable=False)
    __table_args__ = (unique("sync_id", "depot", "item", "variant"),)


class Balance(Row, Base):
    __tablename__ = "warehouse_stock"
    sync_id = col(ForeignKey("stock_sync_log.id"), nullable=False)
    depot = col(Text, nullable=False)
    wms_sku = col(Text, nullable=False)
    available = col(Integer, nullable=False)
    transit = col(Integer, nullable=False)
    __table_args__ = (unique("sync_id", "depot", "wms_sku"),)


class Target(Row, Base):
    __tablename__ = "stock_target"
    mapping_id = col(ForeignKey("sku_mapping.id"), nullable=False)
    listing_id = col(ForeignKey("listing_stock.id"), nullable=False)
    balance_id = col(ForeignKey("warehouse_stock.id"), nullable=False)
    safety = col(Integer, nullable=False)
    ceiling = col(Integer, nullable=False)
    target = col(Integer, nullable=False)
    __table_args__ = (unique("mapping_id", "listing_id", "balance_id"),)


class StockOp(Row, Base):
    __tablename__ = "stock_op"
    target_id = col(ForeignKey("stock_target.id"), nullable=False)
    key = col(ForeignKey("external_ops.idempotency_key"), nullable=False, unique=True)
    status = col(Text, nullable=False)
    trace_id = col(Text)


class Approval(Row, Base):
    __tablename__ = "approval"
    stock_op_id = col(ForeignKey("stock_op.id"), nullable=False, unique=True)
    approved_by = col(Text, nullable=False)
    manual_confirmed = col(Boolean, nullable=False)
