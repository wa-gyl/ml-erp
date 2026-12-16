from fastapi import FastAPI

from app import auth
from app.config import settings
from app.diagnostics import install_diagnostics
from app.routers import health, integration, inventory, ml, operations, products, reserved, skus

app = FastAPI(version=settings.APP_VERSION)
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(integration.router)
app.include_router(ml.router)
app.include_router(skus.router)
app.include_router(operations.router)
app.include_router(products.router)
app.include_router(inventory.router)
app.include_router(reserved.router)
install_diagnostics(app)
