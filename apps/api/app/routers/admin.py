from secrets import compare_digest

from fastapi import APIRouter, Header, HTTPException, Response

from app.config import settings
from app.models.integration import IntegrationCheckLog
from app.routers.skus import DB
from app.scope import scoped

router = APIRouter(prefix="/api/v1/admin")


@router.get("/audit")
def audit(db: DB, response: Response, x_admin_key: str = Header("")):
    key = settings.ADMIN_LOG_KEY
    if len(key) < 32 or not compare_digest(x_admin_key.encode(), key.encode()):
        raise HTTPException(403)
    response.headers["Cache-Control"] = "no-store"
    return db.scalars(scoped(IntegrationCheckLog).order_by(IntegrationCheckLog.id.desc()).limit(50)).all()
