"""An owner can approve an operation that subsequently fails."""
from alembic import op
import sqlalchemy as sa

revision = "0011_execution_error"
down_revision = "0010_local_operations"


def upgrade():
    op.add_column("operation_approval", sa.Column("execution_error", sa.Text()))


def downgrade():
    raise RuntimeError("只允许向前迁移")
