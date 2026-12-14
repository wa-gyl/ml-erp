from alembic import context

from app.db import Base, engine
from app.models import external_ops, inventory, m1, ncm, orders, sku

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
