"""Local shipping metadata and wave progress."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0014_shipping"
down_revision = "0013_products"


def upgrade():
    op.add_column("orders", sa.Column("shipping_work", JSONB()))


def downgrade():
    raise RuntimeError("只允许向前迁移")
