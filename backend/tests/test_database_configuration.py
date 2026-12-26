import pytest

from app.database import (
    _read_boolean,
    _read_integer,
    validate_production_configuration,
)


def test_local_configuration_allows_http_and_non_secure_cookies():
    validate_production_configuration(
        "development",
        "",
        False,
        ["http://localhost:5173"],
    )


def test_production_configuration_requires_database_and_secure_cookies():
    with pytest.raises(ValueError, match="DATABASE_URL"):
        validate_production_configuration(
            "production",
            "",
            True,
            ["https://app.example.com"],
        )

    with pytest.raises(ValueError, match="SESSION_COOKIE_SECURE"):
        validate_production_configuration(
            "production",
            "postgresql://db.example.com/app",
            False,
            ["https://app.example.com"],
        )


def test_production_configuration_requires_https_cors_origins():
    for origin in ("http://localhost:5173", "https://app.example.com/"):
        with pytest.raises(ValueError, match="CORS_ORIGINS"):
            validate_production_configuration(
                "production",
                "postgresql://db.example.com/app",
                True,
                [origin],
            )


def test_production_configuration_accepts_a_valid_https_origin():
    validate_production_configuration(
        "production",
        "postgresql+psycopg://user:password@db.example.com/app",
        True,
        ["https://app.example.com"],
    )


def test_environment_values_are_strictly_validated(monkeypatch):
    monkeypatch.setenv("TEST_BOOL", "sometimes")
    monkeypatch.setenv("TEST_INT", "not-a-number")
    monkeypatch.setenv("TEST_RANGE", "99")

    with pytest.raises(ValueError, match="TEST_BOOL"):
        _read_boolean("TEST_BOOL", False)
    with pytest.raises(ValueError, match="TEST_INT"):
        _read_integer("TEST_INT", 5, 1, 10)
    with pytest.raises(ValueError, match="TEST_RANGE"):
        _read_integer("TEST_RANGE", 5, 1, 10)
