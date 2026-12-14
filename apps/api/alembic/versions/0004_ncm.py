"""Offline NCM review."""
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from alembic import op

revision = "0004"
down_revision = "0003"


def scoped_sku(primary=False):
    return [
        sa.Column("tenant_id", sa.BigInteger(), nullable=False),
        sa.Column("store_id", sa.BigInteger(), nullable=False),
        sa.Column("sku_id", sa.BigInteger(), sa.ForeignKey("sku.id"), primary_key=primary, nullable=False),
    ]


def decision():
    return [
        *scoped_sku(),
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("actor", sa.Text(), nullable=False),
        sa.Column("ts", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def upgrade():
    for name, length in [("ncm", 8), ("cest", 7), ("cfop_interno", 4),
                         ("cfop_interestadual", 4), ("origem", 1), ("unidade", 12)]:
        op.add_column("sku", sa.Column(name, sa.String(length), nullable=True))
    op.create_check_constraint("sku_ncm_digits", "sku", "ncm ~ '^[0-9]{8}$'")
    op.create_table("ncm_task", *scoped_sku(True), sa.Column("status", sa.Text(), nullable=False),
                    sa.Column("result", JSONB()))
    op.create_table("fake_invoice_queue", *scoped_sku(True))
    op.create_table("ncm_approval", *decision(), sa.Column("ncm", sa.String(8), nullable=False))
    op.create_table("ncm_label_history", *decision(),
                    sa.Column("approval_id", sa.BigInteger(), sa.ForeignKey("ncm_approval.id"), nullable=False, unique=True),
                    sa.Column("suggested_ncm", sa.String(8), nullable=False),
                    sa.Column("accepted_ncm", sa.String(8), nullable=False))
    op.create_table("audit_log", *decision(),
                    sa.Column("approval_id", sa.BigInteger(), sa.ForeignKey("ncm_approval.id"), unique=True),
                    sa.Column("action", sa.Text(), nullable=False),
                    sa.Column("before", sa.String(8)), sa.Column("after", sa.String(8)))


def downgrade():
    raise RuntimeError("仅允许追加迁移")
