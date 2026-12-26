from fastapi import Response

from app.core.security import verify_password
from app.models.auth_session import AuthSession
from app.models.user import User
from app.routers import auth as auth_router

from .helpers import csrf, login, register, register_and_login


def test_signup_hashes_password_and_rejects_duplicate_email(client, database):
    response = register(client, "Morgan@example.com", name="Morgan Chen")

    assert response.status_code == 201
    assert response.json()["email"] == "morgan@example.com"
    assert "password_hash" not in response.json()

    user = database.query(User).filter(User.email == "morgan@example.com").one()
    assert user.password_hash.startswith("$argon2id$")
    assert user.password_hash != "correct-horse-battery"
    assert verify_password("correct-horse-battery", user.password_hash)
    assert not verify_password("incorrect-password", user.password_hash)

    duplicate = register(client, "MORGAN@example.com")
    assert duplicate.status_code == 409


def test_login_current_user_and_logout_invalidate_session(client, database):
    register(client, "morgan@example.com")

    invalid = login(client, "morgan@example.com", password="wrong-password")
    assert invalid.status_code == 401

    response = login(client, "morgan@example.com")
    assert response.status_code == 200
    assert "password_hash" not in response.json()["user"]
    assert client.cookies.get("collabspace_session")
    assert "httponly" in response.headers["set-cookie"].lower()
    assert "samesite=lax" in response.headers["set-cookie"].lower()
    assert "secure" not in response.headers["set-cookie"].lower()
    assert "domain=" not in response.headers["set-cookie"].lower()
    assert database.query(AuthSession).count() == 1

    current_user = client.get("/api/auth/me")
    assert current_user.status_code == 200
    assert current_user.json()["user"]["email"] == "morgan@example.com"

    token = csrf(client)
    logged_out = client.post("/api/auth/logout", headers={"X-CSRF-Token": token})
    assert logged_out.status_code == 204
    assert database.query(AuthSession).count() == 0
    assert client.get("/api/auth/me").status_code == 401


def test_protected_routes_reject_anonymous_users(client):
    assert client.get("/api/projects").status_code == 401
    assert client.get("/api/users").status_code == 401


def test_health_route_does_not_expose_database_diagnostic_endpoints(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert client.get("/api/db-test").status_code == 404
    assert client.get("/api/db-health").status_code == 404


def test_signup_rejects_mismatched_confirmation_and_bad_csrf(client):
    token = csrf(client)
    response = client.post(
        "/api/auth/signup",
        headers={"X-CSRF-Token": token},
        json={
            "name": "Morgan Chen",
            "email": "morgan@example.com",
            "password": "correct-horse-battery",
            "confirm_password": "different-horse-battery",
        },
    )
    assert response.status_code == 422
    assert "correct-horse-battery" not in response.text

    invalid_csrf = client.post(
        "/api/auth/signup",
        headers={"X-CSRF-Token": "invalid-token"},
        json={
            "name": "Morgan Chen",
            "email": "morgan@example.com",
            "password": "correct-horse-battery",
            "confirm_password": "correct-horse-battery",
        },
    )
    assert invalid_csrf.status_code == 403

    response = client.post(
        "/api/auth/signup",
        headers={"X-CSRF-Token": token, "Origin": "https://attacker.example"},
        json={
            "name": "Morgan Chen",
            "email": "morgan@example.com",
            "password": "correct-horse-battery",
            "confirm_password": "correct-horse-battery",
        },
    )
    assert response.status_code == 403


def test_production_session_and_csrf_cookies_are_secure_and_host_only(client, monkeypatch):
    monkeypatch.setattr(auth_router, "SESSION_COOKIE_SECURE", True)
    session_response = Response()
    auth_router._set_session_cookie(session_response, "opaque-test-token")
    session_cookie = session_response.headers["set-cookie"].lower()

    csrf_response = client.get("/api/auth/csrf")
    csrf_cookie = csrf_response.headers["set-cookie"].lower()

    assert "secure" in session_cookie
    assert "httponly" in session_cookie
    assert "samesite=lax" in session_cookie
    assert "domain=" not in session_cookie
    assert "secure" in csrf_cookie
    assert "samesite=strict" in csrf_cookie
    assert "httponly" not in csrf_cookie
    assert "domain=" not in csrf_cookie


def test_refresh_rotates_session_and_csrf_credentials(client, database):
    register_and_login(client, "morgan@example.com")
    old_token_hash = database.query(AuthSession).one().token_hash

    refreshed = client.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": csrf(client)},
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["csrf_token"] == client.cookies.get("collabspace_csrf")
    assert database.query(AuthSession).one().token_hash != old_token_hash
    assert client.get("/api/auth/me").status_code == 200


def test_current_user_session_does_not_expose_secrets(client):
    register_and_login(client, "morgan@example.com")

    response = client.get("/api/auth/me")
    assert response.status_code == 200
    assert set(response.json()["user"]) == {"id", "name", "email", "created_at"}
