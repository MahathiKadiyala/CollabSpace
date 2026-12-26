import pytest
from fastapi import HTTPException

from app.dependencies.rate_limit import InMemoryRateLimiter


def test_rate_limiter_rejects_excess_requests_and_expires_the_window():
    now = [100.0]
    limiter = InMemoryRateLimiter(clock=lambda: now[0])

    limiter.check("login", "192.0.2.1", limit=2, window_seconds=60)
    limiter.check("login", "192.0.2.1", limit=2, window_seconds=60)
    with pytest.raises(HTTPException) as error:
        limiter.check("login", "192.0.2.1", limit=2, window_seconds=60)

    assert error.value.status_code == 429
    assert error.value.headers["Retry-After"] == "60"
    now[0] += 60
    limiter.check("login", "192.0.2.1", limit=2, window_seconds=60)


def test_login_endpoint_rate_limits_repeated_requests(client):
    csrf_response = client.get("/api/auth/csrf")
    csrf_token = csrf_response.json()["csrf_token"]
    request = {
        "headers": {"X-CSRF-Token": csrf_token},
        "json": {"email": "absent@example.com", "password": "invalid-password"},
    }

    responses = [client.post("/api/auth/login", **request) for _ in range(10)]
    limited = client.post("/api/auth/login", **request)

    assert all(response.status_code == 401 for response in responses)
    assert limited.status_code == 429
    assert limited.headers["Retry-After"]
    assert limited.json()["detail"] == "Too many requests. Try again later."
