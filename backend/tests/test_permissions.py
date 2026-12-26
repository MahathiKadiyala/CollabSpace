from pathlib import Path

from app.models.file import File as ProjectFile

from .helpers import csrf, login, register_and_login


def create_project(client, name="Private workspace"):
    response = client.post(
        "/api/projects",
        headers={"X-CSRF-Token": csrf(client)},
        json={"name": name},
    )
    assert response.status_code == 201, response.text
    return response.json()


def invite_member(client, project_id, email, role="member"):
    token = csrf(client)
    return client.post(
        f"/api/projects/{project_id}/invitations",
        headers={"X-CSRF-Token": token},
        json={"email": email, "role": role},
    )


def test_projects_tasks_and_collaboration_are_scoped_to_members(client):
    owner = register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client)
    task_response = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Owner-only task"},
    )
    assert task_response.status_code == 201

    member = register_and_login(client, "member@example.com", "Project Member")
    assert client.get("/api/projects").json() == []
    assert client.get(f"/api/projects/{project['id']}").status_code == 403
    assert client.get(f"/api/tasks/{task_response.json()['id']}").status_code == 403
    assert client.get(f"/api/projects/{project['id']}/messages").status_code == 403

    denied_update = client.put(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"name": "Unauthorized edit"},
    )
    assert denied_update.status_code == 403

    client.post(
        "/api/auth/logout",
        headers={"X-CSRF-Token": csrf(client)},
    )
    login(client, "owner@example.com")
    invitation = invite_member(client, project["id"], member["email"])
    assert invitation.status_code == 201

    client.post(
        "/api/auth/logout",
        headers={"X-CSRF-Token": csrf(client)},
    )
    login(client, "member@example.com")
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get(f"/api/projects/{project['id']}").status_code == 200
    assert client.get(f"/api/tasks/{task_response.json()['id']}").status_code == 200

    message = client.post(
        f"/api/projects/{project['id']}/messages",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "content": "Hello from the member"},
    )
    assert message.status_code == 201
    assert message.json()["user_id"] == member["id"]

    spoofed_message = client.post(
        f"/api/projects/{project['id']}/messages",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "user_id": owner["id"], "content": "Spoofed"},
    )
    assert spoofed_message.status_code == 422

    note = client.post(
        f"/api/projects/{project['id']}/notes",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Member note", "content": "Private"},
    )
    assert note.status_code == 201
    assert note.json()["user_id"] == member["id"]

    task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Member task", "assigned_to": member["id"]},
    )
    assert task.status_code == 201


def test_owner_only_permissions_and_viewer_read_only_access(client):
    owner = register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client)
    member = register_and_login(client, "viewer@example.com", "Workspace Viewer")

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "owner@example.com")
    invitation = invite_member(client, project["id"], member["email"], role="Viewer")
    assert invitation.status_code == 201

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "viewer@example.com")
    accepted = client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    )
    assert accepted.status_code == 200
    member_id = accepted.json()["id"]
    assert client.get(f"/api/projects/{project['id']}").status_code == 200
    assert client.get(f"/api/projects/{project['id']}/members").status_code == 200
    assert client.put(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"role": "member"},
    ).status_code == 403
    assert client.delete(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 403
    assert client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Not allowed"},
    ).status_code == 403

    assert client.post(
        f"/api/projects/{project['id']}/messages",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "content": "Not allowed"},
    ).status_code == 403
    assert client.delete(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 403

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "owner@example.com")
    assert client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Cannot assign to viewer", "assigned_to": member["id"]},
    ).status_code == 422
    assert client.put(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"role": "member"},
    ).status_code == 200
    assert client.delete(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204


def test_demoted_viewer_cannot_update_previously_assigned_task(client):
    register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client)
    member = register_and_login(client, "member@example.com", "Project Member")

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "owner@example.com")
    invitation = invite_member(client, project["id"], member["email"])
    assert invitation.status_code == 201

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "member@example.com")
    accepted = client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    )
    assert accepted.status_code == 200
    member_id = accepted.json()["id"]

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "owner@example.com")
    task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Assigned task", "assigned_to": member["id"]},
    )
    assert task.status_code == 201
    assert client.put(
        f"/api/members/{member_id}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"role": "viewer"},
    ).status_code == 200

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "member@example.com")
    assert client.put(
        f"/api/tasks/{task.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"status": "completed"},
    ).status_code == 403
    persisted_task = client.get(f"/api/tasks/{task.json()['id']}")
    assert persisted_task.status_code == 200
    assert persisted_task.json()["status"] == "todo"


def test_invitation_flow_reports_errors_and_updates_the_owner_member_list(client):
    owner = register_and_login(client, "invite-flow-owner@example.com", "Invitation Owner")
    project = create_project(client, "Invitation flow")

    invitee = register_and_login(client, "invite-flow-member@example.com", "Invitation Member")
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, owner["email"])

    unknown_user = invite_member(client, project["id"], "unknown@example.com")
    assert unknown_user.status_code == 404
    assert unknown_user.json()["detail"] == "No registered user found with that email"

    invitation = invite_member(client, project["id"], invitee["email"])
    assert invitation.status_code == 201
    pending = client.get(f"/api/projects/{project['id']}/invitations")
    assert pending.status_code == 200
    assert pending.json()[0]["invitee_email"] == invitee["email"]

    duplicate = invite_member(client, project["id"], invitee["email"])
    assert duplicate.status_code == 409
    assert "already pending" in duplicate.json()["detail"].lower()

    outsider = register_and_login(client, "invite-flow-outsider@example.com", "Invitation Outsider")
    denied = invite_member(client, project["id"], outsider["email"])
    assert denied.status_code == 403

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, invitee["email"])
    accepted = client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    )
    assert accepted.status_code == 200
    assert accepted.json()["email"] == invitee["email"]

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, owner["email"])
    members = client.get(f"/api/projects/{project['id']}/members")
    assert members.status_code == 200
    assert any(member["email"] == invitee["email"] for member in members.json())


def test_file_upload_and_download_require_project_membership(client, tmp_path, monkeypatch):
    from app.routers import collaboration
    from app.storage import LocalFileStorage

    monkeypatch.setattr(collaboration, "file_storage", LocalFileStorage(Path(tmp_path)))
    owner = register_and_login(client, "owner@example.com", "Workspace Owner")
    project = create_project(client)
    member = register_and_login(client, "member@example.com", "Project Member")

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "owner@example.com")
    invitation = invite_member(client, project["id"], member["email"])
    assert invitation.status_code == 201

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "member@example.com")
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    upload = client.post(
        f"/api/projects/{project['id']}/files",
        headers={"X-CSRF-Token": csrf(client)},
        data={"user_id": str(owner["id"])},
        files={"file": ("team.txt", b"team file", "text/plain")},
    )
    assert upload.status_code == 201
    assert upload.json()["user_id"] == member["id"]
    assert upload.json()["uploader_name"] == "Project Member"
    assert upload.json()["size_bytes"] == len(b"team file")
    assert upload.json()["file_url"] == f"/api/files/{upload.json()['id']}/download"

    download = client.get(upload.json()["file_url"])
    assert download.status_code == 200
    assert download.content == b"team file"

    outsider = register_and_login(client, "outsider@example.com", "Workspace Outsider")
    assert outsider["id"] != owner["id"]
    assert client.get(upload.json()["file_url"]).status_code == 403

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "owner@example.com")
    assert client.delete(
        f"/api/files/{upload.json()['id']}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert list(Path(tmp_path).iterdir()) == []


def test_complete_registration_project_logout_and_relogin_journey(client):
    first_user = register_and_login(client, "first@example.com", "First User")
    forged_owner = client.post(
        "/api/projects",
        headers={"X-CSRF-Token": csrf(client)},
        json={"name": "Forged owner", "owner_id": first_user["id"] + 1},
    )
    assert forged_owner.status_code == 422

    project = create_project(client, "My authenticated project")
    assert project["owner_id"] == first_user["id"]
    assert client.get(f"/api/projects/{project['id']}").status_code == 200

    assert client.post(
        "/api/auth/logout",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert client.get("/api/projects").status_code == 401

    register_and_login(client, "second@example.com", "Second User")
    assert client.get(f"/api/projects/{project['id']}").status_code == 403

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    assert login(client, "first@example.com").status_code == 200
    assert client.get(f"/api/projects/{project['id']}").status_code == 200
