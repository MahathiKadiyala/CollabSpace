from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies.auth import get_current_user
from ..models.project import Project
from ..models.project_activity import ProjectActivity
from ..models.project_member import ProjectMember
from ..models.task import Task
from ..models.user import User
from ..schemas.timestamps import serialize_utc

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
def dashboard_summary(
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    accessible_projects = (
        database.query(Project)
        .outerjoin(ProjectMember, ProjectMember.project_id == Project.id)
        .filter(or_(Project.owner_id == current_user.id, ProjectMember.user_id == current_user.id))
        .distinct()
    )
    projects = accessible_projects.all()
    project_ids = [project.id for project in projects]
    assigned_tasks = database.query(Task).filter(Task.assigned_to == current_user.id)
    if project_ids:
        assigned_tasks = assigned_tasks.filter(Task.project_id.in_(project_ids))
    else:
        assigned_tasks = assigned_tasks.filter(Task.id == -1)

    assigned_rows = assigned_tasks.with_entities(Task.status, func.count(Task.id)).group_by(Task.status).all()
    assigned_counts = {task_status: count for task_status, count in assigned_rows}
    assigned_total = sum(assigned_counts.values())
    completed = assigned_counts.get("completed", 0)

    today = date.today()
    deadlines = []
    for task in (
        database.query(Task, Project.name)
        .join(Project, Project.id == Task.project_id)
        .filter(Task.project_id.in_(project_ids), Task.status != "completed", Task.deadline >= today)
        .order_by(Task.deadline, Task.id)
        .limit(10)
        .all()
    ) if project_ids else []:
        item, project_name = task
        deadlines.append({
            "id": f"task-{item.id}",
            "title": item.title,
            "kind": project_name,
            "date": item.deadline,
            "project_id": item.project_id,
        })
    for project in sorted(
        (project for project in projects if project.deadline and project.deadline >= today),
        key=lambda item: (item.deadline, item.id),
    ):
        deadlines.append({
            "id": f"project-{project.id}",
            "title": project.name,
            "kind": "Project",
            "date": project.deadline,
            "project_id": project.id,
        })
    deadlines.sort(key=lambda item: (item["date"], item["id"]))

    recent_activity = (
        database.query(ProjectActivity, Project.name)
        .join(Project, Project.id == ProjectActivity.project_id)
        .filter(ProjectActivity.project_id.in_(project_ids))
        .order_by(ProjectActivity.created_at.desc(), ProjectActivity.id.desc())
        .limit(5)
        .all()
    ) if project_ids else []

    return {
        "total_projects": len(projects),
        "active_projects": sum(project.status in {"active", "in_progress"} for project in projects),
        "completed_projects": sum(project.status == "completed" for project in projects),
        "assigned_tasks": assigned_total,
        "pending_tasks": assigned_total - completed,
        "completed_tasks": completed,
        "upcoming_deadlines": deadlines[:10],
        "recent_activity": [
            {
                "id": activity.id,
                "project_id": activity.project_id,
                "project_name": project_name,
                "actor_name": activity.actor_name,
                "event_type": activity.event_type,
                "description": activity.description,
                "created_at": serialize_utc(activity.created_at),
                "related_type": activity.related_type,
                "related_id": activity.related_id,
            }
            for activity, project_name in recent_activity
        ],
    }


@router.get("/analytics")
def analytics(database: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    today = date.today()
    start = today - timedelta(days=today.weekday() + 35)
    visible = database.query(Project.id).outerjoin(
        ProjectMember, (Project.id == ProjectMember.project_id) & (ProjectMember.user_id == current_user.id)
    ).filter(or_(Project.owner_id == current_user.id, ProjectMember.id.isnot(None)))
    pending = Task.status != "completed"
    overdue = pending & (Task.deadline < today)

    def count_if(condition):
        return func.sum(case((condition, 1), else_=0))

    people = database.query(
        Task.assigned_to, User.name, count_if(pending), count_if(overdue), count_if(Task.status == "completed")
    ).outerjoin(User, User.id == Task.assigned_to).filter(Task.project_id.in_(visible)).group_by(
        Task.assigned_to, User.name
    ).order_by(count_if(pending).desc(), User.name)
    projects = database.query(
        Project.id, Project.name, func.count(Task.id), count_if(Task.status == "completed"), count_if(overdue)
    ).outerjoin(Task, Task.project_id == Project.id).filter(Project.id.in_(visible)).group_by(
        Project.id, Project.name
    ).order_by(Project.name)
    weeks = [{"start": start + timedelta(weeks=i), "completed": 0} for i in range(6)]
    events = database.query(ProjectActivity.created_at).filter(
        ProjectActivity.project_id.in_(visible), ProjectActivity.event_type == "task_completed",
        ProjectActivity.created_at >= start,
    )
    for (timestamp,) in events:
        index = (timestamp.date() - start).days // 7
        if 0 <= index < len(weeks):
            weeks[index]["completed"] += 1
    return {
        "weeks": weeks,
        "people": [{"id": uid, "name": name or "Unassigned", "open": n, "late": late, "done": done}
                   for uid, name, n, late, done in people],
        "projects": [{"id": pid, "name": name, "total": total, "done": done, "late": late}
                     for pid, name, total, done, late in projects],
    }
