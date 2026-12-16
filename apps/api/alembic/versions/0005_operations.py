"""Local store facts, insights and audit."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005_operations"
down_revision = "0004_settings"


def upgrade():
    def fk(name, table):
        return sa.Column(name, sa.BigInteger(), sa.ForeignKey(table + ".id"), nullable=False)

    def fields(names, kind):
        return [sa.Column(name, kind, nullable=False) for name in names.split()]

    def create(name, *columns, unique=None):
        constraints = [] if unique is None else [sa.UniqueConstraint("tenant_id", "store_id", *unique)]
        op.create_table(name, sa.Column("id", sa.BigInteger(), primary_key=True),
                        *fields("tenant_id store_id", sa.BigInteger()),
                        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                                  server_default=sa.func.now()), *columns, *constraints)

    for names, kind in [("number failure buyer city variant task", sa.Text()), ("qty queue", sa.Integer()),
                        ("address_missing", sa.Boolean()), ("price", sa.Numeric(12, 2)),
                        ("deadline allowed_at", sa.DateTime(timezone=True))]:
        for name in names.split():
            op.add_column("orders", sa.Column(name, kind, nullable=True))
    for table in ("sku", "warehouse"):
        op.add_column("orders", sa.Column(table + "_id", sa.BigInteger(),
                                          sa.ForeignKey(table + ".id"), nullable=True))
    op.create_unique_constraint("uq_orders_scope_number", "orders", ["tenant_id", "store_id", "number"])
    create("store", *fields("name site currency", sa.Text()), unique=[])
    create("ad_campaign", fk("sku_id", "sku"), *fields("name", sa.Text()),
           *fields("paused", sa.Boolean()), *fields("bid budget", sa.Numeric(12, 2)),
           *fields("targeting", JSONB()), unique=["name"])
    create("ad_daily", fk("campaign_id", "ad_campaign"), *fields("date", sa.Date()),
           *fields("impressions clicks orders units organic visits", sa.Integer()),
           *fields("spend sales total budget", sa.Numeric(12, 2)), unique=["campaign_id", "date"])
    create("stock_position", fk("sku_id", "sku"), fk("warehouse_id", "warehouse"),
           *fields("available transit safety", sa.Integer()), *fields("mapped", sa.Boolean()),
           unique=["sku_id", "warehouse_id"])
    create("fulfillment_step", fk("order_id", "orders"), *fields("queue", sa.Integer()),
           *fields("action", sa.Text()), *fields("failed", sa.Boolean()))
    create("support_ticket", fk("order_id", "orders"), *fields("state category message translation", sa.Text()))
    create("insight", *fields("key", sa.Text()), *fields("snapshot", JSONB()), unique=["key"])
    create("audit_log", *fields("actor action subject", sa.Text()), *fields("changes", JSONB()))


def downgrade():
    raise RuntimeError("Append-only schema")
