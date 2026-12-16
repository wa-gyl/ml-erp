"""Approved BRL entries and request replay protection."""
import sqlalchemy as sa
from alembic import op

revision = "0012_ledger"
down_revision = "0011_execution_error"


def upgrade():
    op.add_column("operation_approval", sa.Column("request_id", sa.Text()))
    op.create_unique_constraint("uq_operation_request", "operation_approval", ["tenant_id", "store_id", "request_id"])
    op.create_table(
        "ledger_entry",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("tenant_id", sa.BigInteger, nullable=False),
        sa.Column("store_id", sa.BigInteger, nullable=False),
        sa.Column("approval_id", sa.BigInteger, sa.ForeignKey("operation_approval.id"), nullable=False, unique=True),
        sa.Column("day", sa.Date, nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        *(sa.Column(k, sa.Text(), nullable=False) for k in ("book", "category", "note")),
        *(sa.Column(k, sa.Text()) for k in ("warehouse", "number", "supplier", "state")),
        *(sa.Column(k, sa.Integer()) for k in ("sku_count", "units", "received")),
        sa.UniqueConstraint("tenant_id", "store_id", "book", "number"),
    )


def downgrade():
    raise RuntimeError("只允许向前迁移")
