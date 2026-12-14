from fastapi import APIRouter, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.db import engine

router = APIRouter()


@router.get("/healthz")
def health(response: Response):
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        response.status_code = 503
        return {"status": "degraded", "version": settings.APP_VERSION, "db": "error"}
    return {"status": "ok", "version": settings.APP_VERSION, "db": "ok"}
