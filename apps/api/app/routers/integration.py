import re
from sqlalchemy import text
from app.config import settings
from app.auth import credentials, password_hash
from uuid import UUID
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Request, Response
from app.routers.operations import submit, ApprovalView
from sqlalchemy.orm import Session

from app.auth import Input, Login, bearer, login, user
from app.models.integration import IntegrationCheckLog, IntegrationSetting
from app.db import session
from app.scope import scoped
from app.services.integration import Invoice, Key, Platform, Warehouse, expired, public, read, prepare, KEYS

DB = Annotated[Session, Depends(session)]
router = APIRouter(prefix="/api/v1/settings")


@router.post("/session")
def start(data: Login, response: Response, request: Request):
    response.set_cookie("integration_owner", login(data)["access_token"], httponly=True,
                        secure=bool(settings.ERP_CODESPACE) or request.url.scheme == "https", samesite="strict",
                        path="/api/v1", max_age=3600)
    return {"actor": "owner"}


@router.get("/setup")
def setup_status(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"available": bool(settings.ERP_CODESPACE and not credentials()[1])}


@router.post("/setup")
def setup(data: Login, request: Request, response: Response, db: DB):
    origin = f"https://{settings.ERP_CODESPACE}-8080.app.github.dev"
    if not settings.ERP_CODESPACE or request.headers.get("origin") != origin:
        raise HTTPException(403, "请从本实例的私有网页设置管理员")
    if settings.OWNER_PASSWORD_HASH or len(settings.JWT_SECRET) < 32:
        raise HTTPException(403, "设置入口已关闭")
    email = data.username.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9-]+(?:[.][a-z0-9-]+)+", email):
        raise HTTPException(422, "请输入有效邮箱")
    if len(data.password.strip()) < 12:
        raise HTTPException(422, "密码至少需要 12 位")
    created = db.scalar(text("INSERT INTO local_owner VALUES (1, :email, :digest) "
                             "ON CONFLICT (id) DO NOTHING RETURNING id"),
                        {"email": email, "digest": password_hash(data.password)})
    if not created:
        raise HTTPException(409, "管理员已设置，请刷新后登录")
    db.commit()
    return start(data, response, request)


@router.get("/session")
def logged_in(request: Request, response: Response, auth=Depends(bearer)):
    try:
        user(request, response, auth)
    except HTTPException as exc:
        if exc.status_code != 401:
            raise
        return {"active": False}
    return {"active": True}


@router.get("/ready/{key}")
def ready(key: Key, db: DB, actor=Depends(user)):
    row = db.scalar(scoped(IntegrationSetting).filter_by(key=key))
    return {"authorized": bool(row and row.status == "authorized" and not expired(read(row)))}


@router.get("/integrations")
def integrations(db: DB, actor=Depends(user)):
    return [public(row, read(row)) for row in db.scalars(scoped(IntegrationSetting))]


@router.get("/logs")
def logs(db: DB, actor=Depends(user)):
    return db.scalars(scoped(IntegrationCheckLog).order_by(IntegrationCheckLog.id.desc()).limit(50)).all()


RequestId = Annotated[UUID, Header(alias="Idempotency-Key")]


@router.put("/integrations", status_code=202, response_model=ApprovalView)
def configure(form: Annotated[Platform | Invoice | Warehouse, Body(discriminator="key")],
              db: DB, request_id: RequestId, actor=Depends(user)):
    return submit(db, "setting", KEYS.index(form.key), "保存配置", prepare(db, form), request_id)


class Simulation(Input):
    failure: Literal["timeout", "denied"] | None = None


@router.post("/integrations/{key}/test", status_code=202, response_model=ApprovalView)
def test_connection(key: Key, simulation: Simulation, db: DB, request_id: RequestId, actor=Depends(user)):
    return submit(db, "setting", KEYS.index(key), "测试连接", simulation.model_dump(), request_id)


@router.post("/integrations/ml/oauth", status_code=202, response_model=ApprovalView)
def authorize(db: DB, request_id: RequestId, actor=Depends(user)):
    return submit(db, "setting", KEYS.index("ml"), "OAuth 授权", {}, request_id)


@router.delete("/session")
def end_session(response: Response):
    for path in ("/api/v1", "/api/v1/settings"):
        response.delete_cookie("integration_owner", path=path)
    return {"active": False}
