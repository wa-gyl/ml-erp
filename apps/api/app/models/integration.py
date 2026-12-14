from sqlalchemy import BigInteger, DateTime, LargeBinary, Text, func
from sqlalchemy.orm import mapped_column as col

from app.db import Base
from app.scope import StoreScope


class IntegrationSetting(Base):
    __tablename__ = "integration_setting"
    tenant_id = col(BigInteger, primary_key=True)
    store_id = col(BigInteger, primary_key=True)
    key = col(Text, primary_key=True)
    payload_encrypted = col(LargeBinary, nullable=False)
    status = col(Text, nullable=False)
    last_checked_at = col(DateTime(timezone=True))
    last_actor = col(Text, nullable=False)


class IntegrationCheckLog(StoreScope, Base):
    __tablename__ = "integration_check_log"
    id = col(BigInteger, primary_key=True)
    key = col(Text, nullable=False)
    action = col(Text, nullable=False)
    result = col(Text, nullable=False)
    detail = col(Text, nullable=False)
    ts = col(DateTime(timezone=True), nullable=False, server_default=func.now())
    actor = col(Text, nullable=False)
