from pathlib import Path

from .helpers import csrf, login, register_and_login
from .test_permissions import create_project, invite_member


def switch_user(client, email):
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    response = login(client, email)
    assert response.status_code == 200


def test_chat_notes_announcements_and_notifications_are_persisted_and_scoped(client):
    assert client.get("/api/notifications").status_code == 401
    owner = register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client, "Shared project")
    member = register_and_login(client, "member@example.com", "Project Member")

    switch_user(client, owner["email"])
    invitation = invite_member(client, project["id"], member["email"])
    assert invitation.status_code == 201

    switch_user(client, member["email"])
    invitation_notifications = client.get("/api/notifications")
    assert invitation_notifications.status_code == 200
    invite_notice = invitation_notifications.json()[0]
    assert invite_notice["kind"] == "project_invitation"
    assert invite_notice["related_id"] == invitation.json()["id"]
    assert client.get("/api/notifications/unread-count").json() == {"unread_count": 1}
    assert client.patch(
        f"/api/notifications/{invite_notice['id']}/read",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get("/api/notifications/unread-count").json() == {"unread_count": 0}
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200

    note = client.post(
        f"/api/projects/{project['id']}/notes",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Plan", "content": "Initial plan"},
    )
    assert note.status_code == 201
    assert note.json()["creator_name"] == "Project Member"
    updated_note = client.put(
        f"/api/notes/{note.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"content": "Revised plan"},
    )
    assert updated_note.status_code == 200
    assert updated_note.json()["content"] == "Revised plan"

    message = client.post(
        f"/api/projects/{project['id']}/messages",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "content": "A message from the member"},
    )
    assert message.status_code == 201
    assert message.json()["sender_name"] == "Project Member"
    assert len(client.get(f"/api/projects/{project['id']}/messages?after_id=0").json()) == 1
    assert client.get(f"/api/projects/{project['id']}/messages?after_id={message.json()['id']}").json() == []

    switch_user(client, owner["email"])
    owner_notices = client.get("/api/notifications").json()
    assert any(item["kind"] == "invitation_accepted" for item in owner_notices)
    announcement = client.post(
        f"/api/projects/{project['id']}/announcements",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Release", "content": "Release update"},
    )
    assert announcement.status_code == 201
    assert announcement.json()["creator_name"] == "Workspace Owner"

    switch_user(client, member["email"])
    announcements = client.get(f"/api/projects/{project['id']}/announcements").json()
    assert announcements[0]["creator_name"] == "Workspace Owner"
    assert client.put(
        f"/api/announcements/{announcement.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"title": "Unauthorized"},
    ).status_code == 403
    member_notices = client.get("/api/notifications").json()
    message_notice = next(item for item in member_notices if item["kind"] == "new_announcement")
    assert message_notice["message"] == "Release"
    assert client.post(
        "/api/notifications/read-all",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get("/api/notifications/unread-count").json() == {"unread_count": 0}

    switch_user(client, owner["email"])
    assert client.get(f"/api/notifications/{message_notice['id']}/read").status_code == 405
    assert client.patch(
        f"/api/notifications/{message_notice['id']}/read",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 404
    edited = client.put(
        f"/api/announcements/{announcement.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"title": "Release 2"},
    )
    assert edited.status_code == 200
    assert edited.json()["title"] == "Release 2"


def test_task_assignment_and_status_changes_create_targeted_notifications(client):
    owner = register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client)
    member = register_and_login(client, "member@example.com", "Project Member")

    switch_user(client, owner["email"])
    invitation = invite_member(client, project["id"], member["email"])
    switch_user(client, member["email"])
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200

    switch_user(client, owner["email"])
    task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Prepare demo", "assigned_to": member["id"]},
    )
    assert task.status_code == 201
    switch_user(client, member["email"])
    notices = client.get("/api/notifications").json()
    assignment = next(item for item in notices if item["kind"] == "task_assigned")
    assert "Prepare demo" in assignment["message"]
    assert assignment["project_id"] == project["id"]

    updated = client.put(
        f"/api/tasks/{task.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"status": "in_progress"},
    )
    assert updated.status_code == 200
    switch_user(client, owner["email"])
    status_notice = next(
        item for item in client.get("/api/notifications").json()
        if item["kind"] == "task_status_changed"
    )
    assert status_notice["related_id"] == task.json()["id"]


def test_file_type_validation_and_missing_content_are_reported(client, tmp_path, monkeypatch):
    from app.routers import collaboration
    from app.storage import LocalFileStorage

    monkeypatch.setattr(collaboration, "file_storage", LocalFileStorage(Path(tmp_path)))
    register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client)
    headers = {"X-CSRF-Token": csrf(client)}
    monkeypatch.setattr(collaboration, "MAX_UPLOAD_BYTES", 8)

    oversized = client.post(
        f"/api/projects/{project['id']}/files",
        headers=headers,
        files={"file": ("large.txt", b"123456789", "text/plain")},
    )
    assert oversized.status_code == 413
    assert list(Path(tmp_path).iterdir()) == []

    rejected = client.post(
        f"/api/projects/{project['id']}/files",
        headers=headers,
        files={"file": ("malware.exe", b"no executable", "application/octet-stream")},
    )
    assert rejected.status_code == 415

    uploaded = client.post(
        f"/api/projects/{project['id']}/files",
        headers=headers,
        files={"file": ("notes.txt", b"safe", "text/plain")},
    )
    assert uploaded.status_code == 201
    assert uploaded.json()["size_bytes"] == len(b"safe")
    next(Path(tmp_path).iterdir()).unlink()
    missing = client.get(uploaded.json()["file_url"])
    assert missing.status_code == 404


def test_complete_owner_member_collaboration_journey(client, tmp_path, monkeypatch):
    from app.routers import collaboration
    from app.storage import LocalFileStorage

    monkeypatch.setattr(collaboration, "file_storage", LocalFileStorage(Path(tmp_path)))
    owner = register_and_login(client, "journey-owner@example.com", "Journey Owner")
    project = create_project(client, "Journey workspace")
    member = register_and_login(client, "journey-member@example.com", "Journey Member")

    switch_user(client, owner["email"])
    invitation = invite_member(client, project["id"], member["email"])
    assert invitation.status_code == 201
    switch_user(client, member["email"])
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200

    message = client.post(
        f"/api/projects/{project['id']}/messages",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "content": "Persist this collaboration message"},
    )
    note = client.post(
        f"/api/projects/{project['id']}/notes",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Shared note", "content": "First draft"},
    )
    assert message.status_code == 201
    assert note.status_code == 201
    assert client.put(
        f"/api/notes/{note.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"content": "Final draft"},
    ).status_code == 200
    uploaded = client.post(
        f"/api/projects/{project['id']}/files",
        headers={"X-CSRF-Token": csrf(client)},
        files={"file": ("brief.pdf", b"pdf contents", "application/pdf")},
    )
    assert uploaded.status_code == 201
    assert client.get(uploaded.json()["file_url"]).content == b"pdf contents"

    switch_user(client, owner["email"])
    announcement = client.post(
        f"/api/projects/{project['id']}/announcements",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Delivery", "content": "Ready for review"},
    )
    assert announcement.status_code == 201

    switch_user(client, member["email"])
    assert client.get(f"/api/projects/{project['id']}/messages").json()[0]["content"] == "Persist this collaboration message"
    assert client.get(f"/api/projects/{project['id']}/notes").json()[0]["content"] == "Final draft"
    assert client.get(f"/api/projects/{project['id']}/announcements").json()[0]["creator_name"] == "Journey Owner"
    assert client.get(uploaded.json()["file_url"]).content == b"pdf contents"
    assert client.put(
        f"/api/announcements/{announcement.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"title": "Not authorized"},
    ).status_code == 403
    notifications = client.get("/api/notifications").json()
    assert any(item["kind"] == "project_invitation" for item in notifications)
    assert any(item["kind"] == "new_announcement" for item in notifications)
    assert client.post(
        "/api/notifications/read-all",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get("/api/notifications/unread-count").json() == {"unread_count": 0}

    outsider = register_and_login(client, "journey-outsider@example.com", "Journey Outsider")
    assert outsider["id"] != owner["id"]
    assert client.get(f"/api/projects/{project['id']}/messages").status_code == 403
    assert client.get(uploaded.json()["file_url"]).status_code == 403
    assert client.post(
        "/api/auth/logout",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert client.get("/api/notifications").status_code == 401
    assert login(client, member["email"]).status_code == 200
    assert client.get(f"/api/projects/{project['id']}/messages").status_code == 200
