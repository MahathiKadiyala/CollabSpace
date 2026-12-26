from io import BytesIO

import pytest

from app.models.project_member import ProjectMember
from app.models.file import File
from app.models.notification import Notification
from app.routers import projects
from app.storage import LocalFileStorage
from .helpers import csrf, register_and_login
from .test_permissions import create_project


@pytest.mark.parametrize("fail", [False, True])
def test_delete_files_with_project(client, database, monkeypatch, tmp_path, fail):
    user = register_and_login(client, "files@example.com")
    project = create_project(client)
    storage = LocalFileStorage(tmp_path)
    monkeypatch.setattr(projects, "file_storage", storage)
    key, _ = storage.store(BytesIO(b"fixture"), "test.txt", 100)
    database.add(File(user_id=user["id"], project_id=project["id"], filename="test.txt",
                      file_url="/uploads/" + key, storage_key=key))
    database.commit()
    token = csrf(client)
    if fail:
        def reject():
            raise OSError("simulated commit failure")
        monkeypatch.setattr(database, "commit", reject)
    result = client.delete(f"/api/projects/{project['id']}", headers={"X-CSRF-Token": token})
    assert result.status_code == (500 if fail else 204)
    assert database.query(File).count() == int(fail)
    assert (tmp_path / key).exists() == fail
    assert not list(tmp_path.glob(".delete-*"))


def test_paged_lists(client, database):
    user = register_and_login(client, "pages@example.com")
    beta = create_project(client, "Beta")
    database.add(ProjectMember(project_id=beta["id"], user_id=user["id"]))
    database.commit()
    create_project(client, "Alpha")
    row, = client.get("/api/projects?include_members=true&sort=name&limit=1&offset=1").json()
    assert row["name"] == "Beta" and row["can_write"]
    assert row["member_count"] == 1
    assert row["member_preview"][0]["name"] == user["name"]
    for i in range(101):
        database.add(Notification(user_id=user["id"], kind="test", title=str(i),
                                  message="test", dedupe_key=str(i), is_read=i != 0))
    database.commit()
    assert client.get("/api/notifications?offset=100&limit=1").json()[0]["title"] == "0"
    assert client.get("/api/notifications/unread-count").json()["unread_count"] == 1
    assert client.get("/api/notifications?offset=-1").status_code == 422
