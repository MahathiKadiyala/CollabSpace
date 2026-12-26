from sqlalchemy.orm import sessionmaker
from starlette.websockets import WebSocketDisconnect
import pytest

from app.routers import live
from app.services.notifications import create_notification
from .helpers import csrf, register_and_login
from .test_permissions import create_project

ORIGIN = {"origin": "http://localhost:5173"}


def test_task_thread_and_checklist(client):
    register_and_login(client, "author@example.com")
    project = create_project(client)
    headers = {"X-CSRF-Token": csrf(client)}
    task = client.post("/api/tasks", headers=headers, json={
        "title": "Prepare", "project_id": project["id"], "checklist": [{"text": "Notes"}]
    }).json()
    url = f"/api/tasks/{task['id']}"
    assert task["checklist"] == [{"text": "Notes", "done": False}]
    assert client.put(url, headers=headers, json={"checklist": [{"text": " "}]}).status_code == 422
    assert client.post(url + "/comments", headers=headers, json={"content": "Ready"}).status_code == 201
    assert client.get(url + "/comments").json()[0]["content"] == "Ready"
    assert client.delete(url, headers=headers).status_code == 204
    assert client.get(url + "/comments").status_code == 404


def test_live_commit_and_origin(client, database, monkeypatch):
    monkeypatch.setattr(live, "SessionLocal", sessionmaker(bind=database.get_bind()))
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/live", headers=ORIGIN):
            pass
    user = register_and_login(client, "live@example.com")
    project = create_project(client)
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/live", headers={"origin": "https://invalid.example"}):
            pass
    with client.websocket_connect("/api/live", headers=ORIGIN) as socket:
        create_notification(database, user_id=user["id"], kind="test", title="Test",
                            message="Notice", dedupe_key="one")
        database.commit()
        assert socket.receive_json()["type"] == "refresh"
    url = f"/api/live?project_id={project['id']}"
    with client.websocket_connect(url, headers=ORIGIN) as socket:
        assert socket.receive_json()["online"] == [user["name"]]
        response = client.post(f"/api/projects/{project['id']}/messages",
                               headers={"X-CSRF-Token": csrf(client)},
                               json={"project_id": project["id"], "content": "Hello"})
        assert response.status_code == 201
        assert socket.receive_json()["type"] == "refresh"


def test_project_scoped_mentions_and_viewer_comments(client, database, monkeypatch):
    from app.models import ProjectMember
    from .test_collaboration_notifications import switch_user

    monkeypatch.setattr(live, "SessionLocal", sessionmaker(bind=database.get_bind()))
    owner = register_and_login(client, "teamlead@example.com")
    project = create_project(client)
    pid = project["id"]
    task = client.post("/api/tasks", headers={"X-CSRF-Token": csrf(client)}, json={
        "title": "Scope review", "project_id": pid
    }).json()
    switch = f"/api/live?project_id={pid}"
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    viewer = register_and_login(client, "reader@example.com")
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(switch, headers=ORIGIN):
            pass
    database.add(ProjectMember(project_id=pid, user_id=viewer["id"], role="viewer"))
    database.commit()
    response = client.post(f"/api/tasks/{task['id']}/comments", headers={"X-CSRF-Token": csrf(client)},
                           json={"content": "No write access"})
    assert response.status_code == 403
    switch_user(client, owner["email"])
    assert client.post(f"/api/projects/{pid}/messages", headers={"X-CSRF-Token": csrf(client)},
                       json={"project_id": pid, "content": "Hello @reader@example.com"}).status_code == 201
    switch_user(client, viewer["email"])
    assert client.get("/api/notifications").json()[0]["kind"] == "mention"
