"""Product Ads inputs. Existing budget is the daily average in BRL."""
from alembic import op
import sqlalchemy as sa

revision = "0009_product_ads"
down_revision = "0008_realized_costs"


def upgrade():
    op.add_column("ad_campaign", sa.Column("target_metric", sa.Text))
    for name in ("target_value", "unit_price", "unit_receipt", "unit_cost"):
        op.add_column("ad_campaign", sa.Column(name, sa.Numeric(12, 2)))
    for name in ("launched_on", "adjusted_on"):
        op.add_column("ad_campaign", sa.Column(name, sa.Date))
    op.add_column("ad_daily", sa.Column("exhausted_early", sa.Boolean))


def downgrade():
    raise RuntimeError("只允许增量迁移")
