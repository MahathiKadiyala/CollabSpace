from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies.auth import get_current_user, require_project_access
from ..models.announcement import Announcement
from ..models.file import File as ProjectFile
from ..models.message import Message
from ..models.note import Note
from ..models.project import Project
from ..models.project_member import ProjectMember
from ..models.project_invitation import ProjectInvitation
from ..models.project_activity import ProjectActivity
from ..models.task import Task
from ..models.user import User
from ..schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate
from ..services.activity import record_activity
from ..services.notifications import notify_project_members

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    project_data: ProjectCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = Project(**project_data.model_dump(), owner_id=current_user.id)
    database.add(project)
    database.flush()
    record_activity(
        database,
        project_id=project.id,
        actor=current_user,
        event_type="project_created",
        description="created the project",
        dedupe_key=f"project:{project.id}:created",
        related_type="project",
        related_id=project.id,
    )
    database.commit()
    database.refresh(project)
    return project


@router.get("", response_model=list[ProjectResponse])
def list_projects(
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        database.query(Project)
        .outerjoin(ProjectMember, ProjectMember.project_id == Project.id)
        .filter(or_(Project.owner_id == current_user.id, ProjectMember.user_id == current_user.id))
        .distinct()
        .order_by(Project.id)
        .all()
    )


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return require_project_access(project_id, current_user, database)


@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: int,
    project_data: ProjectUpdate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = require_project_access(project_id, current_user, database, owner_only=True)
    updates = project_data.model_dump(exclude_unset=True)
    start_date = updates.get("start_date", project.start_date)
    deadline = updates.get("deadline", project.deadline)
    if start_date and deadline and start_date > deadline:
        raise HTTPException(status_code=422, detail="Start date must be on or before the deadline")
    changed_fields = {
        field: value
        for field, value in updates.items()
        if getattr(project, field) != value
    }
    for field, value in changed_fields.items():
        setattr(project, field, value)

    if changed_fields:
        database.flush()
        changed_labels = ", ".join(field.replace("_", " ") for field in changed_fields)
        record_activity(
            database,
            project_id=project.id,
            actor=current_user,
            event_type="project_updated",
            description=f"updated project details ({changed_labels})",
            dedupe_key=f"project:{project.id}:updated:{project.updated_at.isoformat()}",
            related_type="project",
            related_id=project.id,
        )
        notify_project_members(
            database,
            project,
            actor_id=current_user.id,
            kind="project_updated",
            title=f"{project.name} was updated",
            message=f"{current_user.name} updated project details ({changed_labels}).",
            dedupe_key=f"project:{project.id}:updated:{project.updated_at.isoformat()}",
            related_id=project.id,
            link=f"/projects/{project.id}",
        )
    database.commit()
    database.refresh(project)
    return project


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = require_project_access(project_id, current_user, database, owner_only=True)
    for model in (
        ProjectMember,
        ProjectInvitation,
        ProjectActivity,
        Task,
        Message,
        Note,
        ProjectFile,
        Announcement,
    ):
        database.query(model).filter(model.project_id == project_id).delete(synchronize_session=False)
    database.delete(project)
    database.commit()
