"""Add store scope, cost history and encrypted ML credentials."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0002"
down_revision = "0001"


def upgrade():
    for table in ("sku", "orders", "external_ops"):
        for column in ("tenant_id", "store_id"):
            op.add_column(table, sa.Column(column, sa.BigInteger, nullable=True, server_default="1"))

    op.create_table(
        "sku_cost",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("tenant_id", sa.BigInteger, nullable=False),
        sa.Column("store_id", sa.BigInteger, nullable=False),
        sa.Column("sku_id", sa.BigInteger, sa.ForeignKey("sku.id"), nullable=False),
        sa.Column("purchase_cny", sa.Numeric(12, 2), nullable=False),
        sa.Column("weight_kg", sa.Numeric(12, 4), nullable=False),
        sa.Column("carton", JSONB, nullable=False),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "raw_payload",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("tenant_id", sa.BigInteger, nullable=False),
        sa.Column("store_id", sa.BigInteger, nullable=False),
        sa.Column("operation", sa.Text, nullable=False),
        sa.Column("payload", JSONB, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "ml_credential",
        sa.Column("tenant_id", sa.BigInteger, primary_key=True),
        sa.Column("store_id", sa.BigInteger, primary_key=True),
        sa.Column("seller_id", sa.BigInteger, nullable=False),
        sa.Column("access_token", sa.LargeBinary, nullable=False),
        sa.Column("refresh_token", sa.LargeBinary, nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    raise NotImplementedError("Published schemas are append-only")
