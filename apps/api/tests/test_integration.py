from datetime import datetime, timedelta, timezone

from cryptography.fernet import Fernet
from uuid import uuid4
from app.models.operations import Store, OperationApproval
from test_operations import decide
from app.config import settings
from app.models.integration import IntegrationCheckLog, IntegrationSetting
from app.scope import scope, scoped
from app.services.integration import cipher
from test_m1 import context, login

url = "/api/v1/settings/integrations"
logs = "/api/v1/settings/logs"


def setup(db):
    db.add(Store(**scope(), name="test", site="MLB", currency="BRL"))
    db.commit()


def proposal(client, path, data, method="POST", key=None):
    return client.request(method, path, json=data, headers={"Idempotency-Key": key or str(uuid4())})


def approve(client, pending):
    result = decide(client, pending)
    assert result.status_code == 200, result.text
    return client.get(url).json()[0]


def test_private_credentials(context, monkeypatch):
    client, db = context
    setup(db)
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    data = dict(key="ml", app_id="1024", client_secret="privateValue1234")
    assert client.get(url).status_code == 401
    login(client)
    key = str(uuid4())
    saved = proposal(client, url, data, "PUT", key)
    assert saved.status_code == 202 and not client.get(url).json()
    assert "privateValue" not in str(db.scalar(scoped(OperationApproval)).command)
    assert proposal(client, url, data, "PUT").status_code == 409
    assert approve(client, saved)["values"]["client_secret"] == "1234"
    assert decide(client, saved).status_code == 409
    row = db.scalar(scoped(IntegrationSetting))
    assert b"privateValue" not in row.payload_encrypted
    assert approve(client, proposal(client, url + "/ml/oauth", {}))["status"] == "authorized"
    assert client.get("/api/v1/settings/ready/ml").json() == {"authorized": True}
    assert approve(client, proposal(client, url + "/ml/test", {"failure": "timeout"}))["status"] == "error"
    assert client.get("/api/v1/settings/ready/ml").json() == {"authorized": False}
    assert approve(client, proposal(client, url + "/ml/test", {}))["status"] == "authorized"
    assert proposal(client, url, data, "PUT", key).status_code == 409
    assert approve(client, proposal(client, url, dict(key="ml", app_id="1025"), "PUT"))["status"] == "unconfigured"
    assert "privateValue" not in client.get("/api/v1/ops/audit").text + client.get("/api/v1/ops/approvals").text
    assert b"privateValue" in cipher().decrypt(row.payload_encrypted)
    assert "privateValue" not in saved.text + client.get(url).text + client.get(logs).text
    assert client.get(logs).json()[2]["result"] == "失败"
    monkeypatch.setattr("app.scope.current_tenant", lambda: 42)
    assert client.get(url).json() == client.get(logs).json() == []


def test_log_limit_and_session(context, monkeypatch):
    client, db = context
    setup(db)
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    response = client.post("/api/v1/settings/session", json={"username":"owner","password":"test-only-password"})
    assert "HttpOnly" in response.headers["set-cookie"]
    assert client.get(url).status_code == 200
    data = dict(key="warehouse", name="Local", code="BR", base_url="https://example.invalid",
                app_key="app", app_secret="private-WMS-secret", mode="文件 outbox", mapping=["订单头"])
    assert approve(client, proposal(client, url, data, "PUT"))["values"]["app_secret"] == "cret"
    for i in range(53):
        db.add(IntegrationCheckLog(**scope(), actor="owner", key="ml", action="测试连接",
                                   result="成功", detail=str(i)))
    db.commit()
    entries = client.get(logs).json()
    assert len(entries) == 50 and entries[0]["detail"] == "52" and entries[-1]["detail"] == "3"


def test_expired_certificate(context, monkeypatch):
    client, db = context
    setup(db)
    login(client)
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    data = dict(key="invoice", provider="focus_nfe", base_url="https://example.invalid", api_token="token-1234",
                cnpj="00000000000000", ie="ISENTO", uf="SP", regime="MEI", tax="ICMS", series="1",
                first_number=1, certificate="invalid", password="secret-123")
    assert proposal(client, url, data, "PUT").status_code == 422
    monkeypatch.setattr("app.services.integration.certificate_expiry",
                        lambda *_: (datetime.now(timezone.utc)-timedelta(days=1)).isoformat())
    result = approve(client, proposal(client, url, data, "PUT"))
    assert result["status"] == "error"
    assert client.get("/api/v1/settings/ready/invoice").json() == {"authorized": False}
    assert "password" not in result["values"] and "certificate" not in result["values"]
    assert result["values"]["api_token"] == "1234"
