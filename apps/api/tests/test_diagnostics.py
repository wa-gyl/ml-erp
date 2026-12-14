import json

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import settings
from app.diagnostics import install_diagnostics

PATH = "/api/v1/_diag/errors"


def test_trace_and_history(monkeypatch, capsys):
    monkeypatch.setattr(settings, "APP_ENV", "development")
    app = FastAPI()
    install_diagnostics(app)

    @app.get("/broken")
    def broken():
        raise ValueError("sensitive")

    with TestClient(app) as client:
        response = client.get("/broken?token=sensitive")
        assert response.status_code == 500
        body = response.json()
        assert set(body) == {"code", "message", "trace_id", "detail"}
        log = capsys.readouterr().out
        assert "sensitive" not in log + response.text
        assert json.loads(log)["trace_id"] == body["trace_id"] == response.headers["X-Trace-Id"]
        assert client.get(PATH).json()[0] == json.loads(log)
        for i in range(50):
            assert client.get(f"/missing/{i}").status_code == 404
        records = client.get(PATH).json()
        assert len(records) == 50
        assert records[0]["endpoint"] == "/missing/49"
        assert records[-1]["endpoint"] == "/missing/0"


def test_production_hides_history(monkeypatch):
    monkeypatch.setattr(settings, "APP_ENV", "production")
    app = FastAPI()
    install_diagnostics(app)
    with TestClient(app) as client:
        assert client.get(PATH).status_code == 404
        response = client.post("/api/v1/client-errors", json={})
        assert response.status_code == 422
        assert response.json()["code"] == "HTTP_422"
