from sqlalchemy import BigInteger, DateTime, ForeignKey, LargeBinary, Numeric, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import mapped_column

from app.db import Base
from app.scope import StoreScope


class SkuCost(StoreScope, Base):
    __tablename__ = "sku_cost"

    id = mapped_column(BigInteger, primary_key=True)
    sku_id = mapped_column(ForeignKey("sku.id"), nullable=False)
    purchase_cny = mapped_column(Numeric(12, 2), nullable=False)
    weight_kg = mapped_column(Numeric(12, 4), nullable=False)
    carton = mapped_column(JSONB, nullable=False)
    effective_from = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class RawPayload(StoreScope, Base):
    __tablename__ = "raw_payload"

    id = mapped_column(BigInteger, primary_key=True)
    operation = mapped_column(Text, nullable=False)
    payload = mapped_column(JSONB, nullable=False)
    created_at = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class Credential(StoreScope, Base):
    __tablename__ = "ml_credential"

    tenant_id = mapped_column(BigInteger, primary_key=True)
    store_id = mapped_column(BigInteger, primary_key=True)
    seller_id = mapped_column(BigInteger, nullable=False)
    access_token = mapped_column(LargeBinary, nullable=False)
    refresh_token = mapped_column(LargeBinary, nullable=False)
    expires_at = mapped_column(DateTime(timezone=True), nullable=False)
