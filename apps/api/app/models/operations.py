from sqlalchemy import BigInteger, DateTime, Boolean, Date, ForeignKey, Integer, Numeric, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import mapped_column as col

from app.db import Base
from app.models.inventory import Row, unique


class Store(Row, Base):
    __tablename__ = "store"
    name = col(Text, nullable=False)
    site = col(Text, nullable=False)
    currency = col(Text, nullable=False)
    __table_args__ = (unique(),)


class Campaign(Row, Base):
    __tablename__ = "ad_campaign"
    listing = col(Text)
    target_metric = col(Text)
    target_value = col(Numeric(12, 2))
    launched_on = col(Date)
    adjusted_on = col(Date)
    unit_price = col(Numeric(12, 2))
    unit_receipt = col(Numeric(12, 2))
    unit_cost = col(Numeric(12, 2))

    @property
    def daily_budget(self):
        return self.budget

    sku_id = col(ForeignKey("sku.id"), nullable=False)
    name = col(Text, nullable=False)
    paused = col(Boolean, nullable=False)
    bid = col(Numeric(12, 2), nullable=False)
    budget = col(Numeric(12, 2), nullable=False)
    targeting = col(JSONB, nullable=False)
    __table_args__ = (unique("name"),)


class Daily(Row, Base):
    __tablename__ = "ad_daily"
    purchase = col(Numeric(12, 2))
    inbound = col(Numeric(12, 2))
    commission = col(Numeric(12, 2))
    last_mile = col(Numeric(12, 2))
    packing = col(Numeric(12, 2))
    return_loss = col(Numeric(12, 2))
    exhausted_early = col(Boolean)
    net_profit = col(Numeric(12, 2))
    reviews = col(Integer)
    campaign_id = col(ForeignKey("ad_campaign.id"), nullable=False)
    date = col(Date, nullable=False)
    impressions = col(Integer, nullable=False)
    clicks = col(Integer, nullable=False)
    orders = col(Integer, nullable=False)
    units = col(Integer, nullable=False)
    organic = col(Integer, nullable=False)
    visits = col(Integer, nullable=False)
    spend = col(Numeric(12, 2), nullable=False)
    sales = col(Numeric(12, 2), nullable=False)
    total = col(Numeric(12, 2), nullable=False)
    budget = col(Numeric(12, 2), nullable=False)
    __table_args__ = (unique("campaign_id", "date"),)


class Position(Row, Base):
    """Normalized current stock. Warehouse sync snapshots stay immutable."""
    __tablename__ = "stock_position"
    source_unit = col(Text)
    source_item = col(Text)
    source_variant = col(Text)
    claimed_unit = col(Text)
    sale_state = col(Text)
    sku_id = col(ForeignKey("sku.id"), nullable=False)
    warehouse_id = col(ForeignKey("warehouse.id"), nullable=False)
    available = col(Integer, nullable=False)
    transit = col(Integer, nullable=False)
    capacity = col(Integer)
    sales_7d = col(Integer)
    platform_quantity = col(Integer)
    safety = col(Integer, nullable=False)
    mapped = col(Boolean, nullable=False)
    __table_args__ = (unique("sku_id", "warehouse_id"),)


class Step(Row, Base):
    __tablename__ = "fulfillment_step"
    order_id = col(ForeignKey("orders.id"), nullable=False)
    queue = col(Integer, nullable=False)
    action = col(Text, nullable=False)
    failed = col(Boolean, nullable=False)


class Ticket(Row, Base):
    __tablename__ = "support_ticket"
    order_id = col(ForeignKey("orders.id"), nullable=False)
    state = col(Text, nullable=False)
    category = col(Text, nullable=False)
    message = col(Text, nullable=False)
    note = col(Text)
    translation = col(Text, nullable=False)


class Insight(Row, Base):
    __tablename__ = "insight"
    key = col(Text, nullable=False)
    snapshot = col(JSONB, nullable=False)
    __table_args__ = (unique("key"),)


class Audit(Row, Base):
    __tablename__ = "audit_log"
    actor = col(Text, nullable=False)
    action = col(Text, nullable=False)
    subject = col(Text, nullable=False)
    changes = col(JSONB, nullable=False)


class OperationApproval(Row, Base):
    request_id = col(Text)
    __table_args__ = (unique("request_id"),)
    execution_error = col(Text)
    __tablename__ = "operation_approval"
    kind = col(Text, nullable=False)
    key = col(BigInteger, nullable=False)
    subject = col(Text, nullable=False)
    action = col(Text, nullable=False)
    command = col(JSONB, nullable=False)
    before = col(JSONB, nullable=False)
    after = col(JSONB, nullable=False)
    status = col(Text, nullable=False)
    requested_by = col(Text, nullable=False)
    decided_by = col(Text)
    decided_at = col(DateTime(timezone=True))


class Strategy(Row, Base):
    __tablename__ = "ad_strategy"
    level = col(Text, nullable=False)
    ref = col(Text, nullable=False)
    strategy = col(Text, nullable=False)
    started = col(Date)
    target_roas = col(Numeric(12, 2))
    loss_limit = col(Numeric(12, 2))
    watch_days = col(Integer)
    goal_orders = col(Integer)
    goal_reviews = col(Integer)
    ctr_floor = col(Numeric(12, 2))
    cvr_floor = col(Numeric(12, 2))
    __table_args__ = (unique("level", "ref"),)


class LedgerEntry(Row, Base):
    __tablename__ = "ledger_entry"
    approval_id = col(ForeignKey("operation_approval.id"), nullable=False, unique=True)
    book = col(Text, nullable=False)
    category = col(Text, nullable=False)
    day = col(Date, nullable=False)
    amount = col(Numeric(12, 2), nullable=False)
    note = col(Text, nullable=False)
    warehouse = col(Text)
    number = col(Text)
    supplier = col(Text)
    sku_count = col(Integer)
    units = col(Integer)
    received = col(Integer)
    state = col(Text)
    __table_args__ = (unique("book", "number"),)
