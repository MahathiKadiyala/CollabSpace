from app.routers import account
from .helpers import csrf, register_and_login, login


def test_account_lifecycle(client, monkeypatch):
    sent = {}
    monkeypatch.setattr(account, "mail_ready", lambda: True)
    monkeypatch.setattr(account, "deliver", lambda address, purpose, code: sent.update({purpose: code}))
    email = "auth@example.com"
    register_and_login(client, email)
    password = "correct-horse-battery"

    def post(path, **data):
        return client.post("/api/" + path, headers={"X-CSRF-Token": csrf(client)}, json=data)

    assert post("account/two-step", current=password, enabled=True).status_code == 400
    assert post("account/verification").status_code == 204
    assert post("account/verify", code=sent["verification"]).status_code == 204
    assert post("account/two-step", current=password, enabled=True).status_code == 204
    post("auth/logout")
    assert login(client, email).status_code == 428
    assert post("auth/login", email=email, password=password, code=sent["login"]).status_code == 200
    assert post("auth/login", email=email, password=password, code=sent["login"]).status_code == 400
    assert post("account/two-step", current=password, enabled=False).status_code == 204
    assert post("account/forgot", email=email).status_code == 204
    new = "summer-in-the-city"
    assert post("account/reset", email=email, code=sent["reset"], password=new).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert post("account/reset", email=email, code=sent["reset"], password=password).status_code == 400
    assert login(client, email, new).status_code == 200


def test_sessions_and_password(client):
    email = "sessions@example.com"
    register_and_login(client, email)
    login(client, email)
    assert len(client.get("/api/account").json()["sessions"]) == 2
    headers = {"X-CSRF-Token": csrf(client)}
    assert client.post("/api/account/revoke", headers=headers).status_code == 204
    assert len(client.get("/api/account").json()["sessions"]) == 1
    url = "/api/account/password"
    data = {"current": "incorrect", "password": "new-strong-password"}
    assert client.post(url, headers=headers, json=data).status_code == 400
    data["current"] = "correct-horse-battery"
    assert client.post(url, headers=headers, json=data).status_code == 204
    assert login(client, email).status_code == 401
    assert login(client, email, data["password"]).status_code == 200
