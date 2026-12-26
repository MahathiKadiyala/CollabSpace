import os

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = ""
os.environ["CORS_ORIGINS"] = "http://localhost:5173"
os.environ["SESSION_COOKIE_SECURE"] = "false"
os.environ["SESSION_TTL_SECONDS"] = "604800"
os.environ["DB_POOL_SIZE"] = "5"
os.environ["DB_MAX_OVERFLOW"] = "5"
os.environ["DB_POOL_TIMEOUT_SECONDS"] = "30"
os.environ["DB_POOL_RECYCLE_SECONDS"] = "1800"
os.environ["DB_CONNECT_TIMEOUT_SECONDS"] = "10"
os.environ["DB_POOL_PRE_PING"] = "true"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.database import Base, get_db
from app.dependencies.rate_limit import auth_rate_limiter
from app.main import app


@pytest.fixture
def database():
    auth_rate_limiter.reset()
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)()
    try:
        yield test_session
    finally:
        test_session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()
        auth_rate_limiter.reset()


@pytest.fixture
def client(database):
    def override_get_db():
        yield database

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app, headers={"Origin": "http://localhost:5173"}) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
