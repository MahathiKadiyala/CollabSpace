"""Environment configuration and SQLAlchemy connection setup."""

import ipaddress
from os import getenv
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError, NoSuchModuleError
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def _read_boolean(name: str, default: bool) -> bool:
    value = getenv(name, str(default)).strip().lower()
    if value not in {"true", "false"}:
        raise ValueError(f"{name} must be 'true' or 'false'")
    return value == "true"


def _read_integer(name: str, default: int, minimum: int, maximum: int) -> int:
    raw_value = getenv(name, str(default))
    try:
        value = int(raw_value)
    except ValueError:
        raise ValueError(f"{name} must be an integer") from None
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


def _is_https_origin(origin: str) -> bool:
    try:
        parsed = urlsplit(origin)
        hostname = (parsed.hostname or "").lower().rstrip(".")
        parsed.port
        is_localhost = hostname == "localhost" or hostname.endswith(".localhost")
        try:
            is_localhost = is_localhost or ipaddress.ip_address(hostname).is_loopback
        except ValueError:
            pass
        return (
            parsed.scheme == "https"
            and bool(hostname)
            and not is_localhost
            and parsed.username is None
            and parsed.password is None
            and parsed.path == ""
            and not parsed.query
            and not parsed.fragment
        )
    except ValueError:
        return False


def validate_production_configuration(
    app_env: str,
    database_url: str,
    session_cookie_secure: bool,
    cors_origins: list[str],
) -> None:
    if app_env != "production":
        return
    if not database_url:
        raise ValueError("DATABASE_URL is required in production")
    try:
        if make_url(database_url).get_backend_name() != "postgresql":
            raise ValueError("Production DATABASE_URL must use PostgreSQL")
    except ArgumentError:
        raise ValueError("DATABASE_URL must be a valid SQLAlchemy URL") from None
    if not session_cookie_secure:
        raise ValueError("SESSION_COOKIE_SECURE must be true in production")
    if not cors_origins or any(not _is_https_origin(origin) for origin in cors_origins):
        raise ValueError("Production CORS_ORIGINS must contain only HTTPS origins")


APP_ENV = getenv("APP_ENV", "development").strip().lower()
FRONTEND_URL = getenv("FRONTEND_URL", "http://localhost:5173").strip()
CORS_ORIGINS = [
    origin.strip()
    for origin in getenv("CORS_ORIGINS", FRONTEND_URL).split(",")
    if origin.strip()
]
SESSION_COOKIE_NAME = getenv("SESSION_COOKIE_NAME", "collabspace_session").strip()
CSRF_COOKIE_NAME = getenv("CSRF_COOKIE_NAME", "collabspace_csrf").strip()
SESSION_TTL_SECONDS = _read_integer(
    "SESSION_TTL_SECONDS",
    7 * 24 * 60 * 60,
    60,
    365 * 24 * 60 * 60,
)
SESSION_COOKIE_SECURE = _read_boolean(
    "SESSION_COOKIE_SECURE",
    APP_ENV == "production",
)

DB_POOL_SIZE = _read_integer("DB_POOL_SIZE", 5, 1, 32)
DB_MAX_OVERFLOW = _read_integer("DB_MAX_OVERFLOW", 5, 0, 32)
DB_POOL_TIMEOUT_SECONDS = _read_integer("DB_POOL_TIMEOUT_SECONDS", 30, 1, 120)
DB_POOL_RECYCLE_SECONDS = _read_integer("DB_POOL_RECYCLE_SECONDS", 1800, 30, 86400)
DB_CONNECT_TIMEOUT_SECONDS = _read_integer("DB_CONNECT_TIMEOUT_SECONDS", 10, 1, 120)
DB_POOL_PRE_PING = _read_boolean("DB_POOL_PRE_PING", True)

DATABASE_URL = getenv("DATABASE_URL", "").strip()
validate_production_configuration(
    APP_ENV,
    DATABASE_URL,
    SESSION_COOKIE_SECURE,
    CORS_ORIGINS,
)


def database_configuration_error() -> str | None:
    if not DATABASE_URL:
        return "Missing DATABASE_URL environment variable"
    return None


def _create_engine(database_url: str):
    try:
        url = make_url(database_url)
    except ArgumentError:
        raise ValueError("DATABASE_URL must be a valid SQLAlchemy URL") from None

    options = {"pool_pre_ping": DB_POOL_PRE_PING}
    if url.get_backend_name() == "postgresql":
        options.update(
            pool_size=DB_POOL_SIZE,
            max_overflow=DB_MAX_OVERFLOW,
            pool_timeout=DB_POOL_TIMEOUT_SECONDS,
            pool_recycle=DB_POOL_RECYCLE_SECONDS,
            connect_args={"connect_timeout": DB_CONNECT_TIMEOUT_SECONDS},
        )
    try:
        configured = create_engine(url, **options)
        if url.get_backend_name() == "sqlite":
            @event.listens_for(configured, "connect")
            def enable_foreign_keys(connection, _):
                connection.execute("PRAGMA foreign_keys=ON")
        return configured
    except (ArgumentError, NoSuchModuleError):
        raise ValueError("DATABASE_URL driver configuration is invalid") from None


Base = declarative_base()
engine = _create_engine(DATABASE_URL) if DATABASE_URL else None
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    """Provide a database session to FastAPI endpoints and close it afterward."""
    if engine is None:
        raise RuntimeError(database_configuration_error())

    database = SessionLocal()
    try:
        yield database
    finally:
        database.close()
