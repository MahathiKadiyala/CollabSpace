"""Run with a dedicated, migrated test database. No production configuration is accepted."""
import os
import secrets
from datetime import date, timedelta
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient


def run():
    url = os.environ.get("WORKFLOW_DATABASE_URL")
    if not url or not url.split("/")[-1].startswith("collabspace_test"):
        raise SystemExit("Use a dedicated WORKFLOW_DATABASE_URL named collabspace_test*")
    with TemporaryDirectory() as uploads:
        os.environ.update(DATABASE_URL=url, APP_ENV="test", CORS_ORIGINS="http://localhost:5173",
                          SESSION_COOKIE_SECURE="false", COLLABSPACE_UPLOAD_DIR=uploads)
        from app.main import app
        from app.database import engine
        from alembic.config import Config
        from alembic import command

        command.upgrade(Config("alembic.ini"), "head")
        headers = {"Origin": "http://localhost:5173"}
        with TestClient(app, headers=headers) as owner, TestClient(app, headers=headers) as member:
            check(owner, member)
        engine.dispose()


def check(owner, member):
    def call(client, path, method="GET", expected=200, **kwargs):
        res = client.request(method, "/api/" + path, **kwargs)
        assert res.status_code == expected, (path, res.status_code)
        if res.content:
            return res.json() if "application/json" in res.headers.get("content-type", "") else res.content

    def post(client, path, data, expected=201):
        return call(client, path, "POST", expected, json=data)

    def sign_up(client, name):
        client.headers["X-CSRF-Token"] = call(client, "auth/csrf")["csrf_token"]
        password = secrets.token_urlsafe(20)
        login = {"email": name + secrets.token_hex(5) + "@example.com", "password": password}
        post(client, "auth/signup", dict(login, name=name, confirm_password=password))
        return post(client, "auth/login", login, 200)["user"]

    assert call(owner, "health/ready")["status"] == "ready"
    sign_up(owner, "Owner")
    teammate = sign_up(member, "Teammate")
    project = post(owner, "projects", {"name": "Workflow test"})
    pid = project["id"]
    route = f"projects/{pid}"
    call(member, route, expected=403)
    assert not call(member, "dashboard/analytics")["projects"]
    invite = post(owner, route + "/invitations", {"email": teammate["email"], "role": "member"})
    assert call(member, "invitations")[0]["id"] == invite["id"]
    post(member, f"invitations/{invite['id']}/accept", {}, 200)
    assert call(member, "projects?include_members=true")[0]["can_write"]
    print("PASS signup, login, access boundary, invitation and membership")
    task = post(owner, "tasks", {"project_id": pid, "assigned_to": teammate["id"], "title": "Review",
                "deadline": str(date.today() - timedelta(days=1)), "checklist": [{"text": "Check"}]})
    task_url = f"tasks/{task['id']}"
    assert call(member, "tasks?mine_only=true")[0]["id"] == task["id"]
    assert call(owner, "dashboard/analytics")["projects"][0]["late"] == 1
    post(member, task_url + "/comments", {"content": "Looks good"})
    assert call(owner, task_url + "/comments")[0]["author"] == "Teammate"
    for status in ("in_progress", "review", "completed"):
        call(member, task_url, "PUT", json={"status": status, "checklist": [{"text": "Check", "done": True}]})
    assert call(owner, route)["progress"] == 100
    assert call(member, "dashboard")["completed_tasks"] == 1
    report = call(owner, "dashboard/analytics")
    assert report["weeks"][-1]["completed"] == 1 and report["people"][0]["done"] == 1
    print("PASS assigned tasks, comments, board transitions, progress and analytics")
    socket_url = f"/api/live?project_id={pid}"
    with member.websocket_connect(socket_url) as receiver, owner.websocket_connect(socket_url) as sender:
        assert receiver.receive_json()["type"] == "presence"
        assert set(receiver.receive_json()["online"]) == {"Owner", "Teammate"}
        assert sender.receive_json()["type"] == "presence"
        sender.send_text("typing")
        assert receiver.receive_json() == {"type": "typing", "name": "Owner"}
        with member.websocket_connect("/api/live") as alerts:
            post(owner, route + "/messages", {"project_id": pid, "content": "Thanks @" + teammate["email"]})
            assert receiver.receive_json()["type"] == "refresh"
            assert alerts.receive_json()["type"] == "refresh"
            assert sender.receive_json()["type"] == "refresh"
        sender.close()
        assert receiver.receive_json()["online"] == ["Teammate"]
    print("PASS live presence, typing, chat delivery and notification signals")
    assert call(member, route + "/messages")[0]["sender_name"] == "Owner"
    assert any(n["kind"] == "mention" for n in call(member, "notifications"))
    for path in ("notes", "announcements"):
        post(owner, route + "/" + path, {"project_id": pid, "title": "Update", "content": "Ready"})
        assert call(member, route + "/" + path)[0]["title"] == "Update"
    upload = call(member, route + "/files", "POST", 201, files={"file": ("notes.txt", b"sample", "text/plain")})
    assert call(owner, f"files/{upload['id']}/download") == b"sample"
    assert call(owner, route + "/activity")["items"]
    post(member, "notifications/read-all", {}, 200)
    assert call(member, "notifications/unread-count")["unread_count"] == 0
    print("PASS messages, mentions, notes, announcements, files, activity and notifications")
    call(member, route, "DELETE", 403)
    call(owner, route, "DELETE", 204)
    assert not call(member, "projects")
    for client in (owner, member):
        post(client, "auth/logout", {}, 204)
        call(client, "auth/me", expected=401)
    print("PASS owner-only deletion, cleanup and logout")


if __name__ == "__main__":
    run()
