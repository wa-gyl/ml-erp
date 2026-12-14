from sqlalchemy import BigInteger, Numeric, Text
from sqlalchemy.orm import mapped_column

from app.db import Base
from app.scope import LegacyScope


class Order(LegacyScope, Base):
    __tablename__ = "orders"

    id = mapped_column(BigInteger, primary_key=True)
    shipping_provider = mapped_column(Text)
    shipping_service = mapped_column(Text)
    tracking_number = mapped_column(Text)
    label_url = mapped_column(Text)
    label_status = mapped_column(Text)
    invoice_number = mapped_column(Text)
    invoice_status = mapped_column(Text)
    tax_amount = mapped_column(Numeric(12, 2))
