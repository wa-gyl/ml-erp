"""Measured daily costs in BRL, missing is not zero."""
from alembic import op
import sqlalchemy as sa

revision = "0008_realized_costs"
down_revision = "0007_ad_strategy"


def upgrade():
    for name in ("purchase", "inbound", "commission", "last_mile", "packing", "return_loss"):
        op.add_column("ad_daily", sa.Column(name, sa.Numeric(12, 2)))


def downgrade():
    raise RuntimeError("只允许增量迁移")
