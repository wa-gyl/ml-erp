"""One Codespace administrator, initialized once."""
import sqlalchemy as sa
from alembic import op

revision = "0015_owner"
down_revision = "0014_shipping"


def upgrade():
    op.create_table("local_owner",
                    sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
                    sa.Column("email", sa.String(254), nullable=False),
                    sa.Column("password_hash", sa.Text, nullable=False),
                    sa.CheckConstraint("id = 1"))


def downgrade():
    raise RuntimeError("只允许向前迁移")
