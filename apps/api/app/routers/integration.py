import time
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.auth import Input, Login, approved, bearer, login, owner
from app.models.integration import IntegrationCheckLog, IntegrationSetting
from app.db import session
from app.scope import scoped
from app.services.integration import Invoice, Key, Platform, Warehouse, expired, public, read, save, verify

DB = Annotated[Session, Depends(session)]
router = APIRouter(prefix="/api/v1/settings")


def user(request: Request, response: Response, auth=Depends(bearer)):
    response.headers["Cache-Control"] = "no-store"
    token = request.cookies.get("integration_owner")
    if not auth and token and "authorization" not in request.headers:
        auth = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    return owner(auth)


def approval(actor=Depends(user), x_owner_approve: bool = Header(False)):
    approved(actor, x_owner_approve)
    return actor


@router.post("/session")
def start(data: Login, response: Response, request: Request):
    response.set_cookie("integration_owner", login(data)["access_token"], httponly=True,
                        secure=request.url.scheme == "https", samesite="strict",
                        path="/api/v1", max_age=3600)
    return {"actor": "owner"}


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


@router.put("/integrations")
def configure(form: Annotated[Platform | Invoice | Warehouse, Body(discriminator="key")],
              db: DB, actor=Depends(approval)):
    return save(db, form, actor)


class Simulation(Input):
    failure: Literal["timeout", "denied"] | None = None


@router.post("/integrations/{key}/test")
def test_connection(key: Key, simulation: Simulation, db: DB, actor=Depends(approval)):
    time.sleep(1.5)
    return verify(db, key, actor, failure=simulation.failure)


@router.post("/integrations/ml/oauth")
def authorize(db: DB, actor=Depends(approval)):
    return verify(db, "ml", actor, oauth=True)


@router.delete("/session")
def end_session(response: Response):
    for path in ("/api/v1", "/api/v1/settings"):
        response.delete_cookie("integration_owner", path=path)
    return {"active": False}
