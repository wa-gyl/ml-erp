from alembic import context

from app.db import Base, engine
from app.models import external_ops, integration, inventory, m1, operations, orders, sku

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
