def csrf(client):
    response = client.get("/api/auth/csrf")
    assert response.status_code == 200
    return response.json()["csrf_token"]


def register(client, email, name="Test User", password="correct-horse-battery"):
    token = csrf(client)
    return client.post(
        "/api/auth/signup",
        headers={"X-CSRF-Token": token},
        json={
            "name": name,
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )


def login(client, email, password="correct-horse-battery"):
    token = csrf(client)
    return client.post(
        "/api/auth/login",
        headers={"X-CSRF-Token": token},
        json={"email": email, "password": password},
    )


def register_and_login(client, email, name="Test User"):
    response = register(client, email, name=name)
    assert response.status_code == 201
    response = login(client, email)
    assert response.status_code == 200
    return response.json()["user"]
