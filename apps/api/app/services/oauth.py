import json
from base64 import urlsafe_b64encode
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from secrets import token_urlsafe

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from urllib.parse import urlsplit
from app.models.operations import Audit, OperationApproval
from app.models.integration import IntegrationSetting
from app.services.integration import read
from app.ml_client.oauth import MercadoLivre
from sqlalchemy.orm import Session

from app.config import settings
from app.models.external_ops import ExternalOp
from app.models.m1 import Credential, RawPayload
from app.scope import scope, scoped
from integrations.base import PlatformAdapter


class Token(BaseModel):
    user_id: int = Field(gt=0)
    access_token: str = Field(min_length=1)
    refresh_token: str = Field(min_length=1)
    expires_in: int = Field(gt=0)


def cipher():

    try:
        return Fernet(settings.ML_TOKEN_KEY.encode())
    except ValueError:
        raise HTTPException(503, "未配置有效的 ML 加密密钥") from None


def binding_key():
    return "ml:binding:{tenant_id}:{store_id}".format(**scope())


def state_key(state):
    return "ml:code:" + sha256(state.encode()).hexdigest()


def application(db):
    uri = urlsplit(settings.ML_REDIRECT_URI)
    if (uri.scheme != "https" or not uri.hostname or uri.username or uri.password or
            uri.path != "/api/v1/ml/callback" or uri.query or uri.fragment):
        raise HTTPException(409, "请在服务器配置同源 HTTPS 回调地址")
    cipher()
    app_id, secret = settings.ML_CLIENT_ID, settings.ML_CLIENT_SECRET
    if not app_id and not secret:
        data = read(db.scalar(scoped(IntegrationSetting).filter_by(key="ml")))
        app_id, secret = data.get("app_id"), data.get("client_secret")
    if not app_id or not secret:
        raise HTTPException(409, "服务端尚未配置美客多应用，暂时无法发起授权。")
    fingerprint = sha256(json.dumps([app_id, secret, settings.ML_REDIRECT_URI]).encode()).hexdigest()
    return MercadoLivre(app_id, secret), fingerprint


def plan(db, command):
    provider, fingerprint = application(db)
    if command["revision"] != fingerprint:
        raise HTTPException(409, "应用配置已变化，请重新申请")
    credential = db.scalar(scoped(Credential))
    if credential and credential.seller_id != command["seller_id"]:
        raise HTTPException(409, "不能更换已绑定的卖家账号")
    return None, "Mercado Livre · 巴西站", {}, {
        "卖家 ID": str(command["seller_id"]), "APP_ID": provider.client_id,
        "授权范围": "官网绑定、令牌刷新、只读同步卖家资料、订单、商品与平台库存，不写入平台"}


def latest(db):
    return db.scalar(scoped(OperationApproval).filter_by(kind="ml_oauth")
                     .order_by(OperationApproval.id.desc()).limit(1))


def ready(db, approval, revision):
    return bool(approval and approval.status == "approved" and
                approval.command["revision"] == revision and
                approval.decided_at > datetime.now(timezone.utc) - timedelta(minutes=30) and
                not db.scalar(scoped(ExternalOp).filter_by(idempotency_key=f"ml:permit:{approval.id}")))


def begin(db: Session, provider: PlatformAdapter, approval):
    permit = f"ml:permit:{approval.id}"
    db.add(ExternalOp(**scope(), idempotency_key=permit, provider="ml", op_type="approval",
                      status="done", payload={}))
    box = cipher()
    state, verifier = token_urlsafe(32), token_urlsafe(48)
    challenge = urlsafe_b64encode(sha256(verifier.encode()).digest()).decode().rstrip("=")
    expires = datetime.now(timezone.utc) + timedelta(minutes=10)
    db.add(ExternalOp(**scope(), idempotency_key=state_key(state), provider="ml",
                      op_type="exchange", status="waiting",
                      payload={"approval": approval.id, **approval.command, "verifier": box.encrypt(verifier.encode()).decode(),
                               "expires": expires.isoformat()}))
    db.commit()
    return state, provider.authorization_url(state, challenge)


def status(credential):
    if credential is None:
        return {"authorized": False}
    return {"authorized": credential.expires_at > datetime.now(timezone.utc),
            "seller_id": credential.seller_id, "expires_at": credential.expires_at}


def locked_credential(db):
    # Serialize token rotation, including initial authorization when no row exists.
    db.execute(select(func.pg_advisory_xact_lock(scope()["tenant_id"], scope()["store_id"])))
    return db.scalar(scoped(Credential).with_for_update().execution_options(populate_existing=True))


def execute(db: Session, provider: PlatformAdapter, *, state=None, code=None):
    box = cipher()
    _, revision = application(db)
    credential = locked_credential(db)
    now = datetime.now(timezone.utc)
    if state:
        op = db.scalar(scoped(ExternalOp).filter_by(
            idempotency_key=state_key(state), provider="ml", op_type="exchange",
            status="waiting").with_for_update())
        if not op or datetime.fromisoformat(op.payload["expires"]) <= now:
            raise HTTPException(400, "授权链接过期或已使用")
        approval = latest(db)
        if (not approval or approval.status != "approved" or op.payload.get("approval") != approval.id
                or op.payload.get("revision") != revision):
            raise HTTPException(409, "应用或审批已变化，请重新申请")
    else:
        if credential is None:
            raise HTTPException(409, "请先授权店铺")
        binding = db.scalar(scoped(ExternalOp).filter_by(idempotency_key=binding_key()))
        if not binding or binding.payload.get("revision") != revision:
            raise HTTPException(409, "请先重新授权当前应用")
        if credential.expires_at > now + timedelta(minutes=5):
            return status(credential)
        key = "ml:refresh:" + sha256(credential.refresh_token).hexdigest()
        if db.scalar(scoped(ExternalOp).filter_by(idempotency_key=key)):
            raise HTTPException(409, "刷新结果不确定，请重新授权")
        op = ExternalOp(**scope(), idempotency_key=key, provider="ml", op_type="refresh",
                        payload={}, attempts=0)
        db.add(op)

    op.status = "running"
    op.attempts += 1
    # Persist the claim before egress. Never replay an ambiguous network outcome.
    db.commit()
    credential = locked_credential(db)
    try:
        if op.op_type == "exchange":
            verifier = box.decrypt(op.payload["verifier"]).decode()
            raw = provider.exchange(code, verifier)
        else:
            if not credential or key != "ml:refresh:" + sha256(credential.refresh_token).hexdigest():
                raise ValueError("stale refresh")
            raw = provider.refresh(box.decrypt(credential.refresh_token).decode())
        normalized = Token.model_validate(raw)
        if state and normalized.user_id != op.payload["seller_id"]:
            raise ValueError("wrong seller")
        if credential and normalized.user_id != credential.seller_id:
            raise ValueError("seller mismatch")
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=normalized.expires_in)
    except (httpx.HTTPError, InvalidToken, ValueError, OverflowError):
        op.status, op.last_error, op.payload = "failed", "ML_AUTH_FAILED", {}
        db.commit()
        raise HTTPException(502, "ML 授权或刷新失败，请核对店铺并重新授权") from None

    encrypted = box.encrypt(json.dumps(raw).encode()).decode()
    db.add(RawPayload(**scope(), operation=op.op_type, payload={"encrypted": encrypted}))
    if credential is None:
        credential = Credential(**scope(), seller_id=normalized.user_id)
        db.add(credential)
    credential.access_token = box.encrypt(normalized.access_token.encode())
    credential.refresh_token = box.encrypt(normalized.refresh_token.encode())
    credential.expires_at = expires_at
    if state:
        binding = db.scalar(scoped(ExternalOp).filter_by(idempotency_key=binding_key()))
        if not binding:
            binding = ExternalOp(**scope(), idempotency_key=binding_key(), provider="ml",
                                 op_type="binding", status="done")
            db.add(binding)
        binding.payload = {"revision": revision, "approval": approval.id}
    db.add(Audit(**scope(), actor="owner", action="美客多授权完成" if state else "美客多令牌刷新",
                 subject=str(normalized.user_id), changes={"approval_id": binding.payload["approval"],
                 "expires_at": expires_at.isoformat()}))
    op.status, op.payload = "done", {}
    db.commit()
    return status(credential)
