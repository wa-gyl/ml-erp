from datetime import datetime, timedelta, timezone
from hashlib import scrypt
from secrets import compare_digest, token_bytes

import jwt
from sqlalchemy import text
from app.db import engine
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from app.config import settings

router = APIRouter(prefix="/api/v1")
bearer = HTTPBearer(auto_error=False)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str
    password: str = Field(min_length=1, max_length=256)


def password_hash(password: str, salt: bytes | None = None):
    salt = salt or token_bytes(16)
    digest = scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 << 20)
    return salt.hex() + ":" + digest.hex()


def credentials():
    if settings.OWNER_PASSWORD_HASH or not settings.ERP_CODESPACE:
        return settings.OWNER_USERNAME, settings.OWNER_PASSWORD_HASH
    with engine.connect() as conn:
        return conn.execute(text("SELECT email, password_hash FROM local_owner WHERE id=1")).first() or ("", "")


def signing_key():
    if len(settings.JWT_SECRET) < 32 or not (settings.OWNER_PASSWORD_HASH or settings.ERP_CODESPACE):
        raise HTTPException(503, "请先配置 owner 登录密钥")
    return settings.JWT_SECRET


@router.post("/auth/login")
def login(data: Login):
    key = signing_key()
    username, stored = credentials()
    if not stored:
        raise HTTPException(403, "请先设置管理员账号")
    salt = bytes.fromhex(stored.split(":")[0])
    if not compare_digest(password_hash(data.password, salt), stored) or data.username.strip().casefold() != username.casefold():
        raise HTTPException(401, "账号或密码错误")
    now = datetime.now(timezone.utc)
    claims = {"sub": "owner", "iat": now, "exp": now + timedelta(hours=1)}
    return {"access_token": jwt.encode(claims, key, algorithm="HS256"), "token_type": "bearer"}


def owner(auth: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if auth:
        try:
            claims = jwt.decode(auth.credentials, signing_key(), algorithms=["HS256"],
                                options={"require": ["sub", "iat", "exp"]})
            if claims["sub"] == "owner":
                return "owner"
        except (jwt.InvalidTokenError, TypeError, OverflowError):
            pass
    raise HTTPException(401, "请使用 owner 账号登录", headers={"WWW-Authenticate": "Bearer"})


def user(request: Request, response: Response, auth=Depends(bearer)):
    response.headers["Cache-Control"] = "no-store"
    token = request.cookies.get("integration_owner")
    if not auth and token and "authorization" not in request.headers:
        auth = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    return owner(auth)


def approved(user=Depends(owner), x_owner_approve: bool = Header(False)):
    if not x_owner_approve:
        raise HTTPException(403, "请由 owner 显式批准本次写入")


if __name__ == "__main__":
    from getpass import getpass
    from secrets import token_urlsafe

    from cryptography.fernet import Fernet

    password = getpass("Owner password: ")
    if not 12 <= len(password) <= 256:
        raise SystemExit("密码长度应为 12 至 256 个字符")
    print("OWNER_PASSWORD_HASH=" + password_hash(password))
    print("JWT_SECRET=" + token_urlsafe(48))
    print("ML_TOKEN_KEY=" + Fernet.generate_key().decode())
