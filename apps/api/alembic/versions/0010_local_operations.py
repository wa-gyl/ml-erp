"""Local inventory source facts and ticket notes."""
from alembic import op
import sqlalchemy as sa

revision = "0010_local_operations"
down_revision = "0009_product_ads"


def upgrade():
    op.add_column("support_ticket", sa.Column("note", sa.Text()))
    for field in ("capacity", "sales_7d", "platform_quantity"):
        op.add_column("stock_position", sa.Column(field, sa.Integer()))


def downgrade():
    raise RuntimeError("只允许向前迁移")
