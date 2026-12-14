from sqlalchemy import DateTime, Integer, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import mapped_column

from app.db import Base
from app.scope import LegacyScope


class ExternalOp(LegacyScope, Base):
    __tablename__ = "external_ops"

    idempotency_key = mapped_column(Text, primary_key=True)
    provider = mapped_column(Text, nullable=False)
    op_type = mapped_column(Text, nullable=False)
    payload = mapped_column(JSONB, nullable=False)
    status = mapped_column(Text, nullable=False, server_default="pending")
    attempts = mapped_column(Integer, nullable=False, server_default="0")
    last_error = mapped_column(Text)
    next_retry_at = mapped_column(DateTime(timezone=True))
