from sqlalchemy import BigInteger, DateTime, String, Text, func
from sqlalchemy.orm import mapped_column

from app.db import Base
from app.scope import LegacyScope


class Sku(LegacyScope, Base):
    __tablename__ = "sku"
    ncm = mapped_column(String(8))
    ncm_review = mapped_column(Text)

    id = mapped_column(BigInteger, primary_key=True)
    sku_code = mapped_column(String(100), nullable=False, unique=True)
    name = mapped_column(String(255), nullable=False)
    created_at = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
