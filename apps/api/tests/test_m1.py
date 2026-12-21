import json
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth import password_hash
from app.config import settings
from app.db import engine, session
from app.main import app
from app.ml_client.oauth import MercadoLivre
from app.models.m1 import Credential, RawPayload
from app.models.sku import Sku
from app.scope import scope, scoped
from test_pricing import sample


@pytest.fixture
def context(monkeypatch):
    tenant = 100000000 + uuid4().int % 100000000
    monkeypatch.setattr("app.scope.current_tenant", lambda: tenant)
    monkeypatch.setattr(settings, "OWNER_PASSWORD_HASH", password_hash("test-only-password"))
    monkeypatch.setattr(settings, "JWT_SECRET", uuid4().hex)
    with engine.connect() as conn, conn.begin() as tx:
        with Session(conn, expire_on_commit=False, join_transaction_mode="create_savepoint") as db:
            app.dependency_overrides[session] = lambda: db
            try:
                with TestClient(app) as client:
                    yield client, db
            finally:
                app.dependency_overrides.pop(session)
        tx.rollback()


def login(client):
    response = client.post("/api/v1/auth/login",
                           json={"username": "owner", "password": "test-only-password"})
    assert response.status_code == 200
    client.headers["Authorization"] = "Bearer " + response.json()["access_token"]
    client.headers["X-Owner-Approve"] = "true"


def test_owner_scope_and_quote(context):
    client, db = context
    url = "/api/v1/skus"
    assert client.get(url).status_code == 401
    assert client.post("/api/v1/auth/login", json={"username":"owner","password":"bad"}).status_code == 401
    token = jwt.encode({"sub":"owner","iat":1,"exp":2}, settings.JWT_SECRET, algorithm="HS256")
    assert client.get(url, headers={"Authorization": "Bearer " + token}).status_code == 401
    login(client)
    for tenant, store in [(2, 1), (scope()["tenant_id"], 2)]:
        other = Sku(tenant_id=tenant, store_id=store, sku_code=uuid4().hex, name="isolated")
        db.add(other)
        db.flush()
        assert client.get(f"{url}/{other.id}").status_code == 404
        assert other.id not in [s["id"] for s in client.get(url).json()]
    data = {"sku_code": uuid4().hex, "name": "contract"}
    from app.models.operations import Store
    from test_operations import apply
    db.add(Store(**scope(), name="test", site="MLB", currency="BRL"))
    db.commit()
    assert client.post(url, json={**data, "tenant_id": 2}).status_code == 422
    created = client.post(url, json=data)
    assert not client.get(url).json()
    apply(client, created)
    sku = f"{url}/{client.get(url).json()[0]['id']}"
    for weight in ("0.30", "0.35", "25.01"):
        cost = sample(weight).model_dump(mode="json")
        apply(client, client.post(sku + "/costs", json=cost))
        result = client.post(sku + "/quote", json={})
        if weight == "25.01":
            assert result.status_code == 422
            assert result.json()["message"] == "超出尾程表范围"
        else:
            assert result.json()["price_brl"] == ("71.05" if weight == "0.30" else "71.23")
    assert len(client.get(sku + "/costs").json()) == 3


def test_oauth_encryption_and_rotation(context, monkeypatch):
    client, db = context
    from test_operations import apply
    from app.models.operations import Store
    db.add(Store(**scope(), name="HLSBRASIL", site="MLB", currency="BRL"))
    db.commit()
    client.base_url = "https://testserver"
    assert client.get("/api/v1/ml/status").status_code == 401
    login(client)
    box = Fernet.generate_key()
    monkeypatch.setattr(settings, "ML_CLIENT_ID", "test")
    monkeypatch.setattr(settings, "ML_CLIENT_SECRET", "secret")
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", box.decode())
    monkeypatch.setattr(settings, "ML_REDIRECT_URI", "https://testserver/api/v1/ml/callback")
    calls = []

    def token(self, **grant):
        calls.append(grant)
        return {"user_id": 123, "access_token": "sensitive-access",
                "refresh_token": f"sensitive-refresh-{len(calls)}", "expires_in": 21600}

    monkeypatch.setattr(MercadoLivre, "_token", token)
    url = "/api/v1/ml"
    assert client.post(url + "/authorize").status_code == 403
    def authorize(seller):
        pending = client.post(url + "/requests", json={"seller_id": seller},
                              headers={"Idempotency-Key": str(uuid4())})
        assert pending.status_code == 202, pending.text
        assert client.post(url + "/authorize").status_code == 403
        apply(client, pending)
        assert client.get(url + "/status").json()["ready"]
        auth_url = client.post(url + "/authorize").json()["authorization_url"]
        assert client.post(url + "/authorize").status_code == 403
        return auth_url
    auth_url = authorize(123)
    params = parse_qs(urlparse(auth_url).query)
    state = params["state"][0]
    assert params["code_challenge_method"] == ["S256"]
    callback = url + "/callback?code=test&state="
    assert client.get(callback + "a" * 43).status_code == 400
    result = client.get(callback + state)
    assert result.json()["authorized"] and "sensitive" not in result.text
    client.cookies.set("ml_state", state)
    assert client.get(callback + state).status_code == 400
    assert client.post(url + "/refresh").status_code == 200
    assert len(calls) == 1
    credential = db.scalar(scoped(Credential))
    assert b"sensitive" not in credential.access_token + credential.refresh_token
    credential.expires_at = datetime.now(timezone.utc) + timedelta(minutes=4)
    db.commit()
    assert client.post(url + "/refresh").status_code == 200
    assert calls[1]["refresh_token"] == "sensitive-refresh-1"
    assert Fernet(box).decrypt(credential.refresh_token) == b"sensitive-refresh-2"
    for raw in db.scalars(scoped(RawPayload)):
        assert "sensitive" not in json.dumps(raw.payload)

    assert client.post(url + "/requests", json={"seller_id": 124},
                       headers={"Idempotency-Key": str(uuid4())}).status_code == 409
    cancel = parse_qs(urlparse(authorize(123)).query)["state"][0]
    denied = client.get(url + "/callback?error=access_denied&state=" + cancel,
                        headers={"Accept": "text/html"}, follow_redirects=False)
    assert denied.status_code == 303 and denied.headers["location"].endswith("oauth=cancelled")

    def timeout(self, **grant):
        raise httpx.ReadTimeout("private")

    monkeypatch.setattr(MercadoLivre, "_token", timeout)
    credential.expires_at = datetime.now(timezone.utc)
    db.commit()
    failed = client.post(url + "/refresh")
    assert failed.status_code == 502
    assert "private" not in failed.text
    assert client.post(url + "/refresh").status_code == 409


def test_configured_owner_email(context, monkeypatch):
    client, _ = context
    monkeypatch.setattr(settings, "OWNER_USERNAME", "admin@example.test")
    url = "/api/v1/settings/session"
    protected = "/api/v1/ops/approvals"
    for name in ("owner", "other@example.test"):
        assert client.post(url, json={"username": name, "password": "test-only-password"}).status_code == 401
    assert client.get(protected).status_code == 401
    assert client.post(url, json={"username": "Admin@example.test", "password": "test-only-password"}).is_success
    assert client.get(protected).status_code == 200
    assert client.delete(url).is_success
    assert client.get(protected).status_code == 401


def test_private_codespace_setup_once(context, monkeypatch):
    from contextlib import nullcontext

    client, db = context
    monkeypatch.setattr(settings, "OWNER_PASSWORD_HASH", "")
    monkeypatch.setattr(settings, "ERP_CODESPACE", "")
    monkeypatch.setattr(engine, "connect", lambda: nullcontext(db.connection()))
    url = "/api/v1/settings/setup"
    data = {"username": "first@example.test", "password": "test-only-password"}
    headers = {"Origin": "https://trial-8080.app.github.dev"}
    assert client.post(url, json=data, headers=headers).status_code == 403
    monkeypatch.setattr(settings, "ERP_CODESPACE", "trial")
    assert client.get(url).json() == {"available": True}
    assert client.post(url, json=data).status_code == 403
    assert client.post(url, json=dict(data, password="short"), headers=headers).status_code == 422
    response = client.post(url, json=data, headers=headers)
    assert response.status_code == 200 and "integration_owner" in response.cookies
    assert client.get(url).json() == {"available": False}
    assert client.post(url, json=dict(data, username="second@example.test"), headers=headers).status_code == 409
    assert client.post("/api/v1/auth/login", json=data).status_code == 200
