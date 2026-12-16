import base64
import json
from hashlib import sha256
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.serialization.pkcs12 import load_key_and_certificates
from fastapi import HTTPException
from pydantic import Field, HttpUrl

from app.auth import Input
from app.config import settings
from app.models.integration import IntegrationCheckLog, IntegrationSetting
from app.scope import scope, scoped

KEYS = ("ml", "invoice", "warehouse")
Key = Literal["ml", "invoice", "warehouse"]
Short = Annotated[str, Field(min_length=1, max_length=120)]
Secret = Annotated[str, Field(min_length=5, max_length=2048)]
SECRETS = ("client_secret", "api_token", "app_secret")
FAILURES = {"timeout": "模拟连接超时，请检查 API 地址", "denied": "模拟凭证无效，请核对授权信息"}


class Platform(Input):
    key: Literal["ml"]
    app_id: Short
    client_secret: Secret | None = None


class Invoice(Input):
    key: Literal["invoice"]
    provider: Literal["focus_nfe", "nuvem_fiscal", "tecnospeed", "plugnotas", "custom"]
    base_url: HttpUrl
    api_token: Secret | None = None
    cnpj: str = Field(pattern=r"^[0-9]{14}$")
    ie: Short
    uf: str = Field(pattern="^[A-Z]{2}$")
    regime: Literal["Simples Nacional", "MEI", "Regime Normal"]
    certificate: str | None = Field(None, max_length=1400000)
    password: str | None = Field(None, max_length=256)
    tax: Short
    series: str = Field(pattern="^[0-9]{1,3}$")
    first_number: int = Field(ge=1, le=999999999)


class Warehouse(Input):
    key: Literal["warehouse"]
    name: Short
    code: Short
    base_url: HttpUrl
    app_key: Short
    app_secret: Secret | None = None
    mode: Literal["API 直推", "文件 outbox"]
    mapping: list[Literal["订单头", "收件人", "明细", "面单", "发票", "作业要求"]] = Field(min_length=1, max_length=6)


def cipher():
    try:
        return Fernet(settings.ML_TOKEN_KEY.encode())
    except ValueError:
        raise HTTPException(503, "请先配置有效的 ML_TOKEN_KEY 加密密钥") from None


def read(row):
    if row is None:
        return {}
    try:
        return json.loads(cipher().decrypt(row.payload_encrypted))
    except InvalidToken:
        raise HTTPException(503, "无法解密配置，请核对服务端密钥") from None


def certificate_expiry(encoded, password):
    try:
        raw = base64.b64decode(encoded, validate=True)
        key, cert, _ = load_key_and_certificates(raw, password.encode() if password else None)
        if not key or not cert:
            raise ValueError
        return cert.not_valid_after_utc.isoformat()
    except (ValueError, TypeError, UnsupportedAlgorithm):
        raise HTTPException(422, "A1 证书或密码无效，请选择包含私钥的 PFX / P12 文件") from None


def expired(data):
    return any(datetime.fromisoformat(data[k]) <= datetime.now(timezone.utc)
               for k in ("certificate_expiry", "expires_at") if k in data)


def public(row, data):
    values = {k: v for k, v in data.items() if k not in (*SECRETS, "certificate", "password")}
    for name in SECRETS:
        if name in data:
            values[name] = data[name][-4:]
    return dict(key=row.key, values=values, status="error" if expired(data) else row.status,
                last_checked_at=row.last_checked_at, last_actor=row.last_actor)


def persist(db, row, data, action, actor, reason=""):
    row.payload_encrypted = cipher().encrypt(json.dumps(data).encode())
    row.last_actor = actor
    db.add(row)
    db.add(IntegrationCheckLog(**scope(), key=row.key, actor=actor, action=action,
                               result="失败" if reason else "成功", detail=reason))
    db.flush()
    return public(row, data)


def prepare(db, form):
    row = db.scalar(scoped(IntegrationSetting).filter_by(key=form.key))
    old = read(row)
    data = form.model_dump(mode="json", exclude_none=True, exclude={"key"})
    if form.key != "ml":
        url = form.base_url
        if url.username or url.password or url.query or url.fragment:
            raise HTTPException(422, "API Base URL 不能包含认证信息、查询参数或片段")
    secret = {"ml": "client_secret", "invoice": "api_token", "warehouse": "app_secret"}[form.key]
    if secret not in data:
        if not old.get(secret):
            raise HTTPException(422, "首次保存必须填写密钥或令牌")
        data[secret] = old[secret]
    if form.key == "invoice":
        password = data.pop("password", None)
        if form.certificate:
            data["certificate_expiry"] = certificate_expiry(form.certificate, password)
        elif old.get("certificate"):
            for field in ("certificate", "certificate_expiry"):
                data[field] = old[field]
        else:
            raise HTTPException(422, "请上传 A1 证书")
    return {"encrypted": cipher().encrypt(json.dumps(data).encode()).decode(), "revision": revision(row)}


def revision(row):
    return sha256(row.payload_encrypted).hexdigest() if row else None


def unpack(command):
    try:
        return json.loads(cipher().decrypt(command["encrypted"].encode()))
    except InvalidToken:
        raise HTTPException(409, "配置密钥已变化，请拒绝旧单后重新提交") from None


def plan_setting(db, index, action, command):
    key = KEYS[index]
    row = db.scalar(scoped(IntegrationSetting).filter_by(key=key).with_for_update())
    old = read(row)
    before = public(row, old)["values"] if row else {}
    if action == "保存配置":
        if revision(row) != command["revision"]:
            raise HTTPException(409, "配置已变化，请重新提交")
        data = unpack(command)
        if data == old:
            raise HTTPException(409, "配置未变化")
        row = row or IntegrationSetting(**scope(), key=key)
        after = public(row, data)["values"]
        after["status"] = "保存后需重新验证"
    else:
        if not row:
            raise HTTPException(409, "请先保存配置")
        after = {"operation": action, "simulation": FAILURES.get(command.get("failure"), "本地模拟")}
    before["status"] = row.status
    return row, key, before, after


def execute(db, row, approval, actor):
    if approval.action == "保存配置":
        row.status = "unconfigured"
        row.last_checked_at = None
        return persist(db, row, unpack(approval.command), approval.action, actor)
    return verify(db, row, actor, approval.action == "OAuth 授权", approval.command.get("failure"))


def verify(db, row, actor, oauth, failure):
    key = row.key
    data = read(row)
    now = datetime.now(timezone.utc)
    action = "OAuth 授权" if oauth else "测试连接"
    reason = FAILURES.get(failure, "")
    if oauth:
        data.update(expires_at=(now + timedelta(hours=6)).isoformat(), refreshed_at=now.isoformat())
    elif expired(data):
        reason = "授权已过期，请重新授权" if key == "ml" else "A1 证书已过期，请重新上传"
    elif key == "ml" and "expires_at" not in data:
        reason = "请先完成 OAuth 授权"
    row.last_checked_at = now
    row.status = "error" if reason else "authorized"
    data["error"] = reason
    return persist(db, row, data, action, actor, reason)
