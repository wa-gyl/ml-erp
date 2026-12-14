from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_healthz_returns_200():
    response = TestClient(app).get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": settings.APP_VERSION, "db": "ok"}
