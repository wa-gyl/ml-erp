import json

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.config import settings
from app.diagnostics import install_diagnostics


@pytest.mark.parametrize("env", ["production", "development"])
def test_private_diagnostics(monkeypatch, capsys, env):
    monkeypatch.setattr(settings, "APP_ENV", env)
    app = FastAPI()
    install_diagnostics(app)

    @app.get("/broken")
    def broken():
        raise ValueError("sensitive")

    @app.get("/bad")
    def bad():
        raise HTTPException(400, "SELECT sensitive", headers={"X-Trace-Id": "sensitive"})

    @app.get("/validate")
    def validate(count: int):
        return count

    with TestClient(app) as client:
        for path, status in [("/broken?token=sensitive", 500), ("/bad", 400),
                             ("/validate?count=sensitive", 422), ("/api/v1/_diag/errors", 404)]:
            response = client.get(path)
            assert response.status_code == status
            assert set(response.json()) == {"code", "message"}
            assert "请" in response.json()["message"]
            assert not {"x-trace-id", "x-diagnostics"}.intersection(response.headers)
            log = capsys.readouterr().out
            assert "sensitive" not in log + response.text
            assert json.loads(log)["trace_id"]
            if status == 500:
                assert "broken" in json.loads(log)["stack"][-1]
        assert client.post("/api/v1/client-errors", json={}).status_code == 404
