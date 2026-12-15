from datetime import datetime, timedelta, timezone

from cryptography.fernet import Fernet
from app.config import settings
from app.models.integration import IntegrationCheckLog, IntegrationSetting
from app.scope import scope, scoped
from app.services.integration import cipher
from test_m1 import context, login

url = "/api/v1/settings/integrations"
logs = "/api/v1/admin/audit"
admin = {"X-Admin-Key": "test" * 8}


def test_private_credentials(context, monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_LOG_KEY", admin["X-Admin-Key"])
    client, db = context
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    data = dict(key="ml", app_id="1024", client_secret="privateValue1234")
    assert client.get(url).status_code == 401
    login(client)
    assert client.get("/api/v1/settings/logs").status_code == 404
    assert client.get(logs).status_code == 403
    assert client.put(url, json=data, headers={"X-Owner-Approve": "false"}).status_code == 403
    saved = client.put(url, json=data)
    assert saved.json()["values"]["client_secret"] == "1234"
    row = db.scalar(scoped(IntegrationSetting))
    assert b"privateValue" not in row.payload_encrypted
    assert client.post(url + "/ml/oauth").json()["status"] == "authorized"
    assert client.get("/api/v1/settings/ready/ml").json() == {"authorized": True}
    failure = client.post(url + "/ml/test", json={"failure": "timeout"})
    assert failure.status_code == 409
    assert failure.json() == {"code": "HTTP_409", "message": "模拟连接超时，请检查 API 地址"}
    current = client.get(url).json()[0]
    assert current["status"] == "error" and "error" not in current["values"]
    assert "last_actor" not in current
    assert client.get("/api/v1/settings/ready/ml").json() == {"authorized": False}
    assert client.post(url + "/ml/test", json={}).json()["status"] == "authorized"
    assert client.put(url, json=dict(key="ml", app_id="1025")).json()["status"] == "unconfigured"
    assert b"privateValue" in cipher().decrypt(row.payload_encrypted)
    assert "privateValue" not in saved.text + client.get(url).text + client.get(logs, headers=admin).text
    assert client.get(logs, headers=admin).json()[2]["result"] == "失败"
    monkeypatch.setattr("app.scope.current_tenant", lambda: 42)
    assert client.get(url).json() == client.get(logs, headers=admin).json() == []


def test_log_limit_and_session(context, monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_LOG_KEY", admin["X-Admin-Key"])
    client, db = context
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    response = client.post("/api/v1/settings/session", json={"username":"owner","password":"test-only-password"})
    assert "HttpOnly" in response.headers["set-cookie"]
    assert client.get(logs).status_code == 403
    assert client.get(url).status_code == 200
    data = dict(key="warehouse", name="Local", code="BR", base_url="https://example.invalid",
                app_key="app", app_secret="private-WMS-secret", mode="文件 outbox", mapping=["订单头"])
    assert client.put(url, json=data, headers={"X-Owner-Approve":"true"}).json()["values"]["app_secret"] == "cret"
    for i in range(53):
        db.add(IntegrationCheckLog(**scope(), actor="owner", key="ml", action="测试连接",
                                   result="成功", detail=str(i)))
    db.commit()
    entries = client.get(logs, headers=admin).json()
    assert len(entries) == 50 and entries[0]["detail"] == "52" and entries[-1]["detail"] == "3"


def test_expired_certificate(context, monkeypatch):
    client, db = context
    login(client)
    monkeypatch.setattr(settings, "ML_TOKEN_KEY", Fernet.generate_key().decode())
    data = dict(key="invoice", provider="focus_nfe", base_url="https://example.invalid", api_token="token-1234",
                cnpj="00000000000000", ie="ISENTO", uf="SP", regime="MEI", tax="ICMS", series="1",
                first_number=1, certificate="invalid", password="secret-123")
    assert client.put(url, json=data).status_code == 422
    monkeypatch.setattr("app.services.integration.certificate_expiry",
                        lambda *_: (datetime.now(timezone.utc)-timedelta(days=1)).isoformat())
    result = client.put(url, json=data).json()
    assert result["status"] == "error"
    assert client.get("/api/v1/settings/ready/invoice").json() == {"authorized": False}
    assert "password" not in result["values"] and "certificate" not in result["values"]
    assert result["values"]["api_token"] == "1234"
