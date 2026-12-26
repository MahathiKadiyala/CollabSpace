from app.models.project_invitation import ProjectInvitation

from .helpers import csrf, login, register_and_login


def create_project(client, name="Planning project", **details):
    response = client.post(
        "/api/projects",
        headers={"X-CSRF-Token": csrf(client)},
        json={"name": name, **details},
    )
    assert response.status_code == 201, response.text
    return response.json()


def invite(client, project_id, email, role="member"):
    return client.post(
        f"/api/projects/{project_id}/invitations",
        headers={"X-CSRF-Token": csrf(client)},
        json={"email": email, "role": role},
    )


def test_project_task_crud_assignment_progress_and_dashboard_are_authorized(client, database):
    owner = register_and_login(client, "phase3-owner@example.com", "Phase Three Owner")
    project = create_project(
        client,
        "Launch",
        category="Product",
        start_date="2026-01-02",
        deadline="2026-12-30",
        status="In Progress",
    )
    assert project["owner_id"] == owner["id"]
    assert project["owner"]["email"] == owner["email"]
    assert project["progress"] == 0
    assert client.put(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"progress": 95},
    ).status_code == 422

    updated = client.put(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={
            "name": "Product launch",
            "description": "An updated project description",
            "category": "Engineering",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Product launch"
    assert updated.json()["description"] == "An updated project description"
    assert updated.json()["category"] == "Engineering"
    assert client.put(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"start_date": "2027-01-01"},
    ).status_code == 422

    outsider = register_and_login(client, "phase3-outsider@example.com", "Outside User")
    assert client.get(f"/api/projects/{project['id']}").status_code == 403
    assert client.post(
        "/api/auth/logout",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    login(client, "phase3-owner@example.com")
    private_project = create_project(client, "Owner private project")
    private_task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": private_project["id"], "title": "Private task"},
    ).json()

    invited = register_and_login(client, "phase3-member@example.com", "Project Member")
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "phase3-owner@example.com")
    invitation = invite(client, project["id"], invited["email"])
    assert invitation.status_code == 201, invitation.text
    duplicate_invite = invite(client, project["id"], invited["email"])
    assert duplicate_invite.status_code == 409
    assert "already pending" in duplicate_invite.json()["detail"].lower()
    assert database.query(ProjectInvitation).filter_by(
        project_id=project["id"],
        user_id=invited["id"],
    ).count() == 1
    assert client.post(
        f"/api/projects/{project['id']}/members",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "user_id": outsider["id"], "role": "member"},
    ).status_code == 410

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "phase3-member@example.com")
    pending = client.get("/api/invitations")
    assert pending.status_code == 200
    assert pending.json()[0]["project_name"] == "Product launch"
    assert pending.json()[0]["inviter_name"] == "Phase Three Owner"
    assert client.post(
        f"/api/invitations/{invitation.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get(f"/api/projects/{project['id']}/members").json()[0]["email"] == invited["email"]
    assert client.get(f"/api/projects/{private_project['id']}").status_code == 403
    assert client.get(f"/api/tasks/{private_task['id']}").status_code == 403

    bad_assignment = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Invalid assignee", "assigned_to": outsider["id"]},
    )
    assert bad_assignment.status_code == 422

    first_task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={
            "project_id": project["id"],
            "title": "Implement board",
            "assigned_to": invited["id"],
            "priority": "urgent",
            "deadline": "2026-12-20",
        },
    )
    assert first_task.status_code == 201, first_task.text
    task = first_task.json()
    assert task["priority"] == "urgent"
    assert task["assigned_to"] == invited["id"]
    assert client.get(f"/api/projects/{project['id']}").json()["progress"] == 0
    in_progress = client.put(
        f"/api/tasks/{task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={
            "title": "Implement Kanban board",
            "description": "Board implementation started",
            "status": "In Progress",
            "priority": "low",
        },
    )
    assert in_progress.json()["title"] == "Implement Kanban board"
    assert in_progress.json()["description"] == "Board implementation started"
    assert in_progress.json()["status"] == "in_progress"
    assert in_progress.json()["priority"] == "low"

    second_task = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Write tests"},
    ).json()
    reviewed = client.put(
        f"/api/tasks/{task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"status": "Review", "priority": "medium"},
    )
    assert reviewed.json()["status"] == "review"
    assert reviewed.json()["priority"] == "medium"
    completed = client.put(
        f"/api/tasks/{task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"status": "Completed", "description": "Board is ready", "priority": "high"},
    )
    assert completed.status_code == 200
    assert completed.json()["description"] == "Board is ready"
    assert completed.json()["priority"] == "high"
    assert client.put(
        f"/api/tasks/{task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"status": "blocked"},
    ).status_code == 422
    assert client.put(
        f"/api/tasks/{task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
        json={"priority": "critical"},
    ).status_code == 422
    assert client.get(f"/api/projects/{project['id']}").json()["progress"] == 50

    dashboard = client.get("/api/dashboard").json()
    assert dashboard["total_projects"] == 1
    assert dashboard["assigned_tasks"] == 1
    assert dashboard["completed_tasks"] == 1
    assert dashboard["active_projects"] == 1
    assert dashboard["recent_activity"]
    assert all(item["project_id"] == project["id"] for item in dashboard["recent_activity"])
    assert all(item["project_name"] == "Product launch" for item in dashboard["recent_activity"])
    assert all(item["actor_name"] for item in dashboard["recent_activity"])
    assert any(item["event_type"] == "task_completed" for item in dashboard["recent_activity"])

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "phase3-owner@example.com")
    persisted_tasks = client.get(f"/api/projects/{project['id']}/tasks")
    assert persisted_tasks.status_code == 200
    assert len(persisted_tasks.json()) == 2
    assert client.get(f"/api/projects/{project['id']}").json()["progress"] == 50
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "phase3-member@example.com")

    assert client.get(f"/api/tasks/{task['id']}").status_code == 200
    assert client.delete(
        f"/api/tasks/{second_task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert client.get(f"/api/tasks/{second_task['id']}").status_code == 404
    assert client.get(f"/api/projects/{project['id']}").json()["progress"] == 100
    assert client.delete(
        f"/api/tasks/{task['id']}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert client.get(f"/api/tasks/{task['id']}").status_code == 404
    assert client.get(f"/api/projects/{project['id']}/tasks").json() == []
    assert client.get(f"/api/projects/{project['id']}").json()["progress"] == 0

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "phase3-owner@example.com")
    assert client.delete(
        f"/api/projects/{project['id']}",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 204
    assert client.get(f"/api/projects/{project['id']}").status_code == 404
    assert all(item["id"] != project["id"] for item in client.get("/api/projects").json())
    assert client.get("/api/dashboard").json()["total_projects"] == 1


def test_invitation_rejection_and_viewer_role_permissions(client):
    owner = register_and_login(client, "invite-owner@example.com", "Owner")
    project = create_project(client, "Invite review")
    viewer = register_and_login(client, "invite-viewer@example.com", "Viewer")
    outsider = register_and_login(client, "invite-outsider@example.com", "Outsider")

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "invite-owner@example.com")
    assert invite(client, project["id"], owner["email"]).status_code == 409
    invite_response = invite(client, project["id"], viewer["email"], "viewer")
    assert invite_response.status_code == 201
    assert client.get(f"/api/projects/{project['id']}/users?email=invite-viewer").json()[0]["email"] == viewer["email"]
    assert client.get(f"/api/projects/{project['id']}/users?email=invite-outsider").status_code == 200

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "invite-outsider@example.com")
    assert client.post(
        f"/api/invitations/{invite_response.json()['id']}/accept",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 403
    assert client.get("/api/invitations").json() == []

    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf(client)})
    login(client, "invite-viewer@example.com")
    assert client.post(
        f"/api/invitations/{invite_response.json()['id']}/reject",
        headers={"X-CSRF-Token": csrf(client)},
    ).status_code == 200
    assert client.get("/api/invitations").json() == []

    assert client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf(client)},
        json={"project_id": project["id"], "title": "Viewer cannot create"},
    ).status_code == 403
    assert owner["id"] != viewer["id"]
