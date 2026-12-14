"""Encrypted offline integrations and verification history."""
from alembic import op
import sqlalchemy as sa

revision = "0004_settings"
down_revision = "0003"


def upgrade():
    op.create_table(
        "integration_setting",
        sa.Column("tenant_id", sa.BigInteger(), primary_key=True),
        sa.Column("store_id", sa.BigInteger(), primary_key=True),
        sa.Column("key", sa.Text(), primary_key=True),
        sa.Column("payload_encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("last_checked_at", sa.DateTime(timezone=True)),
        sa.Column("last_actor", sa.Text(), nullable=False),
    )
    op.create_table(
        "integration_check_log",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("tenant_id", sa.BigInteger(), nullable=False),
        sa.Column("store_id", sa.BigInteger(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("result", sa.Text(), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False),
        sa.Column("ts", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("actor", sa.Text(), nullable=False),
    )


def downgrade():
    raise RuntimeError("仅允许追加迁移")
