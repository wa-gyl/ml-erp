from sqlalchemy import BigInteger, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import mapped_column as col

from app.db import Base
from app.scope import StoreScope


class Task(StoreScope, Base):
    __tablename__ = "ncm_task"
    sku_id = col(ForeignKey("sku.id"), primary_key=True)
    status = col(Text, nullable=False)
    result = col(JSONB)


class Decision(StoreScope):
    id = col(BigInteger, primary_key=True)
    sku_id = col(ForeignKey("sku.id"), nullable=False)
    actor = col(Text, nullable=False)
    ts = col(DateTime(timezone=True), nullable=False, server_default=func.now())


class NcmApproval(Decision, Base):
    __tablename__ = "ncm_approval"
    ncm = col(String(8), nullable=False)


class History(Decision, Base):
    __tablename__ = "ncm_label_history"
    approval_id = col(ForeignKey("ncm_approval.id"), nullable=False, unique=True)
    suggested_ncm = col(String(8), nullable=False)
    accepted_ncm = col(String(8), nullable=False)


class Audit(Decision, Base):
    __tablename__ = "audit_log"
    approval_id = col(ForeignKey("ncm_approval.id"), unique=True)
    action = col(Text, nullable=False)
    before = col(String(8))
    after = col(String(8))


class InvoiceQueue(StoreScope, Base):
    __tablename__ = "fake_invoice_queue"
    sku_id = col(ForeignKey("sku.id"), primary_key=True)
