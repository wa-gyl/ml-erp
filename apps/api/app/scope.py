from sqlalchemy import BigInteger, select
from sqlalchemy.orm import mapped_column

from app.config import STORE_ID, TENANT_ID


def current_tenant() -> int:
    return TENANT_ID


def scope():
    return {"tenant_id": current_tenant(), "store_id": STORE_ID}


def scoped(model):
    return select(model).filter_by(**scope())


class LegacyScope:
    tenant_id = mapped_column(BigInteger, nullable=True, server_default="1")
    store_id = mapped_column(BigInteger, nullable=True, server_default="1")


class StoreScope:
    tenant_id = mapped_column(BigInteger, nullable=False)
    store_id = mapped_column(BigInteger, nullable=False)
