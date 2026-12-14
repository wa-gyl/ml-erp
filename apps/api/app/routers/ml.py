import logging
from secrets import compare_digest
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.auth import approved, owner
from app.config import settings
from app.db import session
from app.ml_client.oauth import MercadoLivre
from app.models.m1 import Credential
from app.scope import scoped
from app.services import oauth

router = APIRouter(prefix="/api/v1/ml")
DB = Annotated[Session, Depends(session)]
Provider = Annotated[MercadoLivre, Depends(lambda: MercadoLivre())]
CALLBACK = "/api/v1/ml/callback"

# Uvicorn access logs include query parameters, including single-use codes.
logging.getLogger("uvicorn.access").addFilter(lambda record: CALLBACK not in record.getMessage())


@router.post("/authorize", dependencies=[Depends(approved)])
def authorize(db: DB, provider: Provider, response: Response):
    state, url = oauth.begin(db, provider)
    response.set_cookie("ml_state", state, httponly=True, samesite="lax", max_age=600,
                        secure=settings.ML_REDIRECT_URI.startswith("https://"), path=CALLBACK)
    response.headers["Cache-Control"] = "no-store"
    return {"authorization_url": url}


@router.get("/callback")
def callback(db: DB, provider: Provider, response: Response,
             code: str = Query(min_length=1), state: str = Query(pattern=r"^[\w-]{43}$"),
             ml_state: str = Cookie("")):
    if not compare_digest(state.encode(), ml_state.encode()):
        raise HTTPException(400, "授权状态不匹配")
    response.delete_cookie("ml_state", path=CALLBACK)
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return oauth.execute(db, provider, state=state, code=code)


@router.post("/refresh", dependencies=[Depends(approved)])
def refresh(db: DB, provider: Provider):
    return oauth.execute(db, provider)


@router.get("/status", dependencies=[Depends(owner)])
def status(db: DB):
    return oauth.status(db.scalar(scoped(Credential)))
