from fastapi import FastAPI

from app.config import settings
from app.routers import health, reserved

app = FastAPI(version=settings.APP_VERSION)
app.include_router(health.router)
app.include_router(reserved.router)
