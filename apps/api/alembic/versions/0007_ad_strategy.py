"""Scoped seller strategies and optional measured daily outcomes."""
from alembic import op
import sqlalchemy as sa

revision = "0007_ad_strategy"
down_revision = "0006_approvals"


def upgrade():
    op.add_column("ad_campaign", sa.Column("listing", sa.Text()))
    op.add_column("ad_daily", sa.Column("net_profit", sa.Numeric(12, 2)))
    op.add_column("ad_daily", sa.Column("reviews", sa.Integer()))
    op.create_table(
        "ad_strategy", sa.Column("id", sa.BigInteger, primary_key=True),
        *(sa.Column(k, sa.BigInteger, nullable=False) for k in ("tenant_id", "store_id")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        *(sa.Column(k, sa.Text, nullable=False) for k in ("level", "ref", "strategy")),
        sa.Column("started", sa.Date),
        *(sa.Column(k, sa.Numeric(12, 2)) for k in ("target_roas", "loss_limit", "ctr_floor", "cvr_floor")),
        *(sa.Column(k, sa.Integer) for k in ("watch_days", "goal_orders", "goal_reviews")),
        sa.UniqueConstraint("tenant_id", "store_id", "level", "ref")
    )


def downgrade():
    raise RuntimeError("只允许增量迁移")
