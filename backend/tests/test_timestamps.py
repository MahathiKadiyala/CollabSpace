from datetime import datetime

from app.models.announcement import Announcement
from app.models.notification import Notification

from .helpers import csrf, register_and_login
from .test_permissions import create_project


def test_utc_timestamps_are_unambiguous_across_collaboration_responses(client, database):
    owner = register_and_login(client, "timestamps@example.com", "Timestamp Owner")
    project = create_project(client, "Timestamp project")
    assert project["created_at"].endswith("Z")

    headers = {"X-CSRF-Token": csrf(client)}
    message = client.post(
        f"/api/projects/{project['id']}/messages",
        headers=headers,
        json={"project_id": project["id"], "content": "UTC timestamp"},
    )
    assert message.status_code == 201
    assert message.json()["created_at"].endswith("Z")

    announcement = client.post(
        f"/api/projects/{project['id']}/announcements",
        headers=headers,
        json={"project_id": project["id"], "title": "Known time", "content": "UTC timestamp"},
    )
    assert announcement.status_code == 201
    saved_announcement = database.query(Announcement).filter_by(id=announcement.json()["id"]).one()
    saved_announcement.created_at = datetime(2026, 11, 27, 14, 23)
    database.commit()

    serialized_announcement = client.get(
        f"/api/projects/{project['id']}/announcements"
    ).json()[0]
    assert serialized_announcement["created_at"] == "2026-11-27T14:23:00Z"

    activity = client.get(f"/api/projects/{project['id']}/activity")
    assert activity.status_code == 200
    assert all(item["created_at"].endswith("Z") for item in activity.json()["items"])
    dashboard_activity = client.get("/api/dashboard").json()["recent_activity"]
    assert all(item["created_at"].endswith("Z") for item in dashboard_activity)

    database.add(Notification(
        user_id=owner["id"],
        project_id=project["id"],
        kind="timestamp_test",
        title="Timestamp",
        message="Stored in UTC",
        dedupe_key="timestamp-test",
        is_read=True,
        created_at=datetime(2026, 11, 27, 14, 23),
        read_at=datetime(2026, 11, 27, 14, 24),
    ))
    database.commit()
    notification = client.get("/api/notifications").json()[0]
    assert notification["created_at"] == "2026-11-27T14:23:00Z"
    assert notification["read_at"] == "2026-11-27T14:24:00Z"
