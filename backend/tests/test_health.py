from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from app import main
from app.database import Base


def test_health_endpoint_is_liveness_only(client, monkeypatch):
    class UnavailableEngine:
        def connect(self):
            raise OperationalError("SELECT 1", {}, Exception("private connection detail"))

    monkeypatch.setattr(main, "engine", UnavailableEngine())

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readiness_executes_lightweight_database_query(client, monkeypatch):
    test_engine = create_engine("sqlite://")
    monkeypatch.setattr(main, "engine", test_engine)

    response = client.get("/api/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready"}
    test_engine.dispose()


def test_readiness_failure_is_sanitized(client, monkeypatch):
    class UnavailableEngine:
        def connect(self):
            raise OperationalError("SELECT 1", {}, Exception("private connection detail"))

    monkeypatch.setattr(main, "engine", UnavailableEngine())

    response = client.get("/api/health/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}
    assert "private connection detail" not in response.text


def test_readiness_without_database_is_unavailable(client, monkeypatch):
    monkeypatch.setattr(main, "engine", None)

    response = client.get("/api/health/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}


def test_application_startup_does_not_create_schema(monkeypatch):
    def reject_schema_creation(*args, **kwargs):
        raise AssertionError("Application startup must not create database tables")

    monkeypatch.setattr(Base.metadata, "create_all", reject_schema_creation)
    with TestClient(main.app) as client:
        assert client.get("/api/health").json() == {"status": "ok"}
