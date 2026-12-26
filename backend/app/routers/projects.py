import logging
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from ..storage import file_storage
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


class MemberPreview(BaseModel):
    id: int
    name: str


class ProjectListItem(ProjectResponse):
    member_preview: list[MemberPreview] | None
    member_count: int | None
    can_write: bool


@router.get("", response_model=list[ProjectListItem])
def list_projects(
    include_members: bool = False,
    limit: int | None = Query(None, ge=1, le=100),
    offset: int = Query(0, ge=0),
    search: str = Query("", max_length=100),
    sort: Literal["id", "name", "newest"] = "id",
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        database.query(Project, ProjectMember.role).options(joinedload(Project.owner))
        .outerjoin(ProjectMember, (ProjectMember.project_id == Project.id)
                   & (ProjectMember.user_id == current_user.id))
        .filter(or_(Project.owner_id == current_user.id, ProjectMember.id.isnot(None)))
    )
    if search.strip():
        query = query.filter(Project.name.icontains(search.strip(), autoescape=True))
    order = {"id": Project.id, "name": Project.name, "newest": Project.id.desc()}
    rows = query.order_by(order[sort], Project.id).offset(offset).limit(limit).all()
    items = {}
    for project, role in rows:
        items[project.id] = ProjectListItem(
            **ProjectResponse.model_validate(project).model_dump(),
            can_write=project.owner_id == current_user.id or bool(role and role.strip().lower() != "viewer"),
            member_preview=[] if include_members else None,
            member_count=0 if include_members else None,
        )

    if include_members and items:
        ranked = database.query(
            ProjectMember.project_id, ProjectMember.id, User.name,
            func.row_number().over(partition_by=ProjectMember.project_id,
                                   order_by=ProjectMember.id).label("position"),
            func.count().over(partition_by=ProjectMember.project_id).label("total"),
        ).join(User, User.id == ProjectMember.user_id).filter(
            ProjectMember.project_id.in_(list(items))
        ).subquery()
        for row in database.query(ranked).filter(ranked.c.position <= 4).order_by(ranked.c.id):
            item = items[row.project_id]
            item.member_preview.append(MemberPreview(id=row.id, name=row.name))
            item.member_count = row.total
    return list(items.values())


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
    staged = []
    logger = logging.getLogger(__name__)
    try:
        files = database.query(ProjectFile).filter_by(project_id=project_id).with_for_update()
        for item in files:
            key = item.storage_key or Path(item.file_url).name
            temporary = file_storage.stage_delete(key)
            if temporary:
                staged.append((temporary, key))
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

    except Exception as exc:
        database.rollback()
        for temporary, key in reversed(staged):
            try:
                file_storage.restore(temporary, key)
            except OSError:
                logger.exception("Failed to restore staged upload %s", temporary)
        raise HTTPException(500, "Could not delete project") from exc

    for temporary, _ in staged:
        try:
            file_storage.finalize_delete(temporary)
        except OSError:
            logger.exception("Failed to purge staged upload %s", temporary)
