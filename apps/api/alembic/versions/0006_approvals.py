"""Persistent owner decisions for local operations."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006_approvals"
down_revision = "0005_operations"


def upgrade():
    op.add_column("orders", sa.Column("street", sa.Text()))
    op.create_table(
        "operation_approval", sa.Column("id", sa.BigInteger, primary_key=True),
        *(sa.Column(k, sa.BigInteger, nullable=False) for k in ("tenant_id", "store_id", "key")),
        *(sa.Column(k, sa.Text, nullable=False) for k in ("kind", "subject", "action", "status", "requested_by")),
        *(sa.Column(k, JSONB, nullable=False) for k in ("command", "before", "after")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("decided_by", sa.Text), sa.Column("decided_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("status in ('pending','approved','rejected')"),
    )


def downgrade():
    raise RuntimeError("只允许增量迁移")
