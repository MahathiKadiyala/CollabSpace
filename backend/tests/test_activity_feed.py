from pathlib import Path

from app.models.project_activity import ProjectActivity
from app.models.notification import Notification

from .helpers import csrf, login, register_and_login
from .test_project_task_management import create_project, invite


def test_project_activity_tracks_supported_events_and_is_member_scoped(client, database, tmp_path, monkeypatch):
    from app.routers import collaboration
    from app.storage import LocalFileStorage

    monkeypatch.setattr(collaboration, "file_storage", LocalFileStorage(Path(tmp_path)))
    owner = register_and_login(client, "activity-owner@example.com", "Activity Owner")
    project = create_project(client, "Activity workspace")
    headers = {"X-CSRF-Token": csrf(client)}

    initial = client.get(f"/api/projects/{project['id']}/activity")
    assert initial.status_code == 200
    assert initial.json()["items"][0]["event_type"] == "project_created"
    assert initial.json()["items"][0]["actor_name"] == "Activity Owner"
    assert initial.json()["items"][0]["actor_id"] == owner["id"]
    assert initial.json()["items"][0]["created_at"]

    assert client.put(
        f"/api/projects/{project['id']}",
        headers=headers,
        json={"name": "Activity workspace updated"},
    ).status_code == 200

    member = register_and_login(client, "activity-member@example.com", "Activity Member")
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, owner["email"])
    invitation = invite(client, project["id"], member["email"])
    assert invitation.status_code == 201

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, member["email"])
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get(f"/api/projects/{project['id']}/activity").status_code == 200

    message = client.post(
        f"/api/projects/{project['id']}/messages",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "content": "Activity should not notify every member"},
    )
    assert message.status_code == 201
    note = client.post(
        f"/api/projects/{project['id']}/notes",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Plan", "content": "First draft"},
    )
    assert note.status_code == 201
    assert client.put(
        f"/api/notes/{note.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"content": "Revised draft"},
    ).status_code == 200

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, owner["email"])
    task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Prepare release", "assigned_to": member["id"]},
    )
    assert task.status_code == 201
    assert task.json()["assigned_to"] == member["id"]
    assert client.put(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"description": "Updated collaboration workspace"},
    ).status_code == 200
    assert client.put(
        f"/api/tasks/{task.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"status": "completed", "description": "Release is ready"},
    ).status_code == 200

    uploaded = client.post(
        f"/api/projects/{project['id']}/files",
        headers={"X-CSRF-Token": csrf(client)},
        files={"file": ("release.txt", b"release notes", "text/plain")},
    )
    assert uploaded.status_code == 201
    announcement = client.post(
        f"/api/projects/{project['id']}/announcements",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Release", "content": "Ready"},
    )
    assert announcement.status_code == 201
    assert client.put(
        f"/api/announcements/{announcement.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"content": "Shipped"},
    ).status_code == 200
    member_id = client.get(f"/api/projects/{project['id']}/members").json()[0]["id"]
    assert client.put(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"role": "viewer"},
    ).status_code == 200
    assert client.put(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"role": "viewer"},
    ).status_code == 200

    page = client.get(f"/api/projects/{project['id']}/activity?limit=5").json()
    assert page["has_more"] is True
    assert page["next_cursor"] is not None
    assert page["items"] == sorted(page["items"], key=lambda item: (item["created_at"], item["id"]))
    older_page = client.get(
        f"/api/projects/{project['id']}/activity?limit=5&before_id={page['next_cursor']}"
    ).json()
    assert older_page["items"]
    assert max(item["id"] for item in older_page["items"]) < min(item["id"] for item in page["items"])

    all_activity = []
    cursor = None
    while True:
        query = f"/api/projects/{project['id']}/activity?limit=100"
        if cursor:
            query += f"&before_id={cursor}"
        result = client.get(query).json()
        all_activity = result["items"] + all_activity
        if not result["has_more"]:
            break
        cursor = result["next_cursor"]

    event_types = [item["event_type"] for item in all_activity]
    assert {
        "project_created",
        "project_updated",
        "member_invited",
        "member_joined",
        "message_sent",
        "note_created",
        "note_updated",
        "task_created",
        "task_assigned",
        "task_updated",
        "task_completed",
        "file_uploaded",
        "announcement_created",
        "announcement_updated",
        "member_role_changed",
    }.issubset(set(event_types))
    assert all(item["actor_name"] and item["created_at"] for item in all_activity)
    persisted_activity_keys = database.query(ProjectActivity.dedupe_key).filter_by(
        project_id=project["id"],
    ).all()
    assert len(persisted_activity_keys) == len(set(persisted_activity_keys))
    assert not any(
        item["event_type"] == "member_role_changed" and "viewer to viewer" in item["description"]
        for item in all_activity
    )
    assert client.get(f"/api/projects/{project['id']}/activity?limit=0").status_code == 422

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, member["email"])
    member_notifications = client.get("/api/notifications").json()
    assert any(item["kind"] == "project_updated" for item in member_notifications)
    assert any(item["kind"] == "task_assigned" for item in member_notifications)
    assert any(item["kind"] == "new_announcement" for item in member_notifications)
    assert any(item["kind"] == "announcement_updated" for item in member_notifications)
    assert any(item["kind"] == "member_role_changed" for item in member_notifications)
    assert not any(item["kind"] == "new_message" for item in member_notifications)
    assert all(item["link"] for item in member_notifications if item["project_id"] == project["id"])
    notification_keys = database.query(Notification.user_id, Notification.dedupe_key).all()
    assert len(notification_keys) == len(set(notification_keys))
    assert client.get("/api/notifications/unread-count").json()["unread_count"] > 0

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, owner["email"])
    owner_notifications = client.get("/api/notifications").json()
    assert any(item["kind"] == "invitation_accepted" for item in owner_notifications)
    assert not any(item["kind"] == "task_assigned" for item in owner_notifications)
    assert client.get(f"/api/projects/{project['id']}/activity").json()["items"]

    outsider = register_and_login(client, "activity-outsider@example.com", "Activity Outsider")
    assert outsider["id"] not in {owner["id"], member["id"]}
    assert client.get(f"/api/projects/{project['id']}/activity").status_code == 403
    assert client.get("/api/dashboard").json()["recent_activity"] == []

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, owner["email"])
    assert client.delete(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert database.query(ProjectActivity).filter_by(
        project_id=project["id"],
        event_type="member_removed",
    ).count() == 1
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, member["email"])
    removed_notice = client.get("/api/notifications").json()
    assert any(item["kind"] == "member_removed" for item in removed_notice)
    assert client.get(f"/api/projects/{project['id']}/activity").status_code == 403


def test_activity_and_notifications_are_not_duplicated_for_unchanged_updates(client, database):
    register_and_login(client, "activity-dedupe-owner@example.com", "Dedupe Owner")
    project = create_project(client, "No duplicate events")
    headers = {"X-CSRF-Token": csrf(client)}
    for _ in range(2):
        response = client.put(
            f"/api/projects/{project['id']}",
            headers=headers,
            json={"name": "No duplicate events"},
        )
        assert response.status_code == 200

    activity = client.get(f"/api/projects/{project['id']}/activity").json()["items"]
    assert [item["event_type"] for item in activity].count("project_created") == 1
    assert [item["event_type"] for item in activity].count("project_updated") == 0
    assert client.get("/api/notifications/unread-count").json() == {"unread_count": 0}
    assert database.query(ProjectActivity).filter_by(project_id=project["id"]).count() == 1
    assert database.query(Notification).count() == 0
