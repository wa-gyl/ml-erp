from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.db import engine

router = APIRouter()


@router.get("/healthz")
def health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "数据库连接失败") from None
    return {"status": "ok", "version": settings.APP_VERSION, "db": "ok"}
