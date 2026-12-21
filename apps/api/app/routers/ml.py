import logging
from secrets import compare_digest
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import Field
from sqlalchemy.orm import Session

from app.auth import Input, user
from app.config import settings
from app.db import session
from app.models.external_ops import ExternalOp
from app.models.m1 import Credential
from app.routers.operations import ApprovalView, submit
from app.scope import scoped
from app.services import oauth
from app.services.ml_sync import snapshot
from app.services.approval import lock_store

router = APIRouter(prefix="/api/v1/ml")
DB = Annotated[Session, Depends(session)]
CALLBACK = "/api/v1/ml/callback"
logging.getLogger("uvicorn.access").addFilter(lambda record: CALLBACK not in record.getMessage())


class Application(Input):
    seller_id: int = Field(gt=0, le=9223372036854775807)


@router.post("/requests", status_code=202, response_model=ApprovalView)
def propose(data: Application, db: DB, request_id: Annotated[UUID, Header(alias="Idempotency-Key")],
            actor=Depends(user)):
    _, revision = oauth.application(db)
    return submit(db, "ml_oauth", 0, "美客多真实授权",
                  {"revision": revision, "seller_id": data.seller_id, "read_snapshot": True}, request_id)


@router.post("/authorize")
def authorize(db: DB, response: Response, actor=Depends(user)):
    lock_store(db)
    provider, revision = oauth.application(db)
    approval = oauth.latest(db)
    if not oauth.ready(db, approval, revision):
        raise HTTPException(403, "请先提交并批准新的授权申请")
    state, url = oauth.begin(db, provider, approval)
    response.set_cookie("ml_state", state, httponly=True, samesite="lax", max_age=600,
                        secure=True, path=CALLBACK)
    return {"authorization_url": url}


@router.get("/callback")
def callback(db: DB, request: Request, response: Response, code: str = "", state: str = "",
             ml_state: str = Cookie("")):
    browser = "text/html" in request.headers.get("accept", "")
    try:
        if len(state) != 43 or not compare_digest(state.encode(), ml_state.encode()):
            raise HTTPException(400, "授权状态不匹配")
        if not code:
            raise HTTPException(400, "未收到授权码")
        provider, _ = oauth.application(db)
        result = oauth.execute(db, provider, state=state, code=code)
        outcome = "returned"
    except HTTPException:
        if not browser:
            raise
        outcome = "failed" if code else "cancelled"
    if browser:
        response = RedirectResponse("/settings/authorization?oauth=" + outcome, status_code=303)
    response.delete_cookie("ml_state", path=CALLBACK, secure=True)
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response if browser else result


@router.post("/refresh")
def refresh(db: DB, actor=Depends(user)):
    provider, _ = oauth.application(db)
    return oauth.execute(db, provider)


@router.get("/status")
def status(db: DB, actor=Depends(user)):
    current = oauth.status(db.scalar(scoped(Credential)))
    result = dict(**current, redirect_uri=settings.ML_REDIRECT_URI, ready=False)
    try:
        provider, revision = oauth.application(db)
    except HTTPException as exc:
        return {**result, "authorized": False, "problem": exc.detail}
    binding = db.scalar(scoped(ExternalOp).filter_by(idempotency_key=oauth.binding_key()))
    if not binding or binding.payload.get("revision") != revision:
        result["authorized"] = False
    return {**result, "app_id": provider.client_id, "ready": oauth.ready(db, oauth.latest(db), revision)}


@router.get("/snapshot")
@router.post("/snapshot")
def read_snapshot(request: Request, db: DB, page: Annotated[int, Query(ge=0, le=49)] = 0,
                  actor=Depends(user)):
    return {"snapshot": snapshot(db, page, request.method == "POST")}
