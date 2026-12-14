"""M0 skeleton and reserved integration columns."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0001"
down_revision = None


def upgrade():
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.create_table(
        "sku",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("sku_code", sa.String(100), nullable=False, unique=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "orders",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("shipping_provider", sa.Text),
        sa.Column("shipping_service", sa.Text),
        sa.Column("tracking_number", sa.Text),
        sa.Column("label_url", sa.Text),
        sa.Column("label_status", sa.Text),
        sa.Column("invoice_number", sa.Text),
        sa.Column("invoice_status", sa.Text),
        sa.Column("tax_amount", sa.Numeric(12, 2)),
    )
    op.create_table(
        "external_ops",
        sa.Column("idempotency_key", sa.Text, primary_key=True),
        sa.Column("provider", sa.Text, nullable=False),
        sa.Column("op_type", sa.Text, nullable=False),
        sa.Column("payload", JSONB, nullable=False),
        sa.Column("status", sa.Text, nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text),
        sa.Column("next_retry_at", sa.DateTime(timezone=True)),
    )


def downgrade():
    raise NotImplementedError("Published schemas are append-only")
