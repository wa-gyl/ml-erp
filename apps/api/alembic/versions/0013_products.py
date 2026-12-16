"""Keep source identities separate from approved links."""
import sqlalchemy as sa
from alembic import op

revision = "0013_products"
down_revision = "0012_ledger"


def upgrade():
    op.add_column("sku", sa.Column("ncm", sa.String(8)))
    op.add_column("sku", sa.Column("ncm_review", sa.Text()))
    for name in ("source_unit", "source_item", "source_variant", "claimed_unit", "sale_state"):
        op.add_column("stock_position", sa.Column(name, sa.Text()))
    op.add_column("sku_mapping", sa.Column("enabled", sa.Boolean()))
    op.add_column("sku_mapping", sa.Column("changed_at", sa.DateTime(timezone=True)))


def downgrade():
    raise RuntimeError("只允许向前迁移")
