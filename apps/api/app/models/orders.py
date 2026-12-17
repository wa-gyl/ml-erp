from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, Numeric, Text, UniqueConstraint
from sqlalchemy.orm import mapped_column

from app.db import Base
from app.scope import LegacyScope


class Order(LegacyScope, Base):
    __tablename__ = "orders"

    id = mapped_column(BigInteger, primary_key=True)
    shipping_work = mapped_column(JSONB)
    shipping_provider = mapped_column(Text)
    shipping_service = mapped_column(Text)
    tracking_number = mapped_column(Text)
    label_url = mapped_column(Text)
    label_status = mapped_column(Text)
    invoice_number = mapped_column(Text)
    invoice_status = mapped_column(Text)
    tax_amount = mapped_column(Numeric(12, 2))
    number = mapped_column(Text)
    sku_id = mapped_column(ForeignKey("sku.id"), nullable=True)
    warehouse_id = mapped_column(ForeignKey("warehouse.id"), nullable=True)
    qty = mapped_column(Integer)
    price = mapped_column(Numeric(12, 2))
    queue = mapped_column(Integer)
    deadline = mapped_column(DateTime(timezone=True))
    allowed_at = mapped_column(DateTime(timezone=True))
    failure = mapped_column(Text)
    buyer = mapped_column(Text)
    city = mapped_column(Text)
    variant = mapped_column(Text)
    address_missing = mapped_column(Boolean)
    street = mapped_column(Text)
    task = mapped_column(Text)
    __table_args__ = (UniqueConstraint("tenant_id", "store_id", "number"),)
