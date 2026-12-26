from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import case, func, or_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies.auth import (
    get_current_user,
    require_project_access,
    require_project_participant,
)
from ..models.project import Project
from ..models.project_member import ProjectMember
from ..models.task import Task
from ..models.task_comment import TaskComment
from ..schemas.timestamps import serialize_utc
from ..models.user import User
from ..schemas.task import TaskCreate, TaskResponse, TaskUpdate
from ..services.activity import record_activity
from ..services.notifications import create_notification, notify_project_members

router = APIRouter(prefix="/api", tags=["tasks"])


def update_project_progress(project_id: int, database: Session):
    project = database.get(Project, project_id)
    if project is None:
        return
    total, completed = database.query(
        func.count(Task.id),
        func.sum(case((Task.status == "completed", 1), else_=0)),
    ).filter(Task.project_id == project_id).one()
    project.progress = (completed * 100 + total // 2) // total if total else 0


def _task_for_user(task_id: int, user: User, database: Session, *, write: bool = False):
    task = database.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    require_project_access(task.project_id, user, database, write=write)
    return task


@router.post("/tasks", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    task_data: TaskCreate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(task_data.project_id, current_user, database, write=True)
    if task_data.assigned_to is not None:
        require_project_participant(task_data.project_id, task_data.assigned_to, database)

    task = Task(**task_data.model_dump())
    database.add(task)
    try:
        database.flush()
        update_project_progress(task.project_id, database)
        record_activity(
            database,
            project_id=task.project_id,
            actor=current_user,
            event_type="task_created",
            description=f"created task '{task.title}'",
            dedupe_key=f"task:{task.id}:created",
            related_type="task",
            related_id=task.id,
        )
        if task.assigned_to is not None:
            record_activity(
                database,
                project_id=task.project_id,
                actor=current_user,
                event_type="task_assigned",
                description=f"assigned '{task.title}' to {task.assignee.name}",
                dedupe_key=f"task:{task.id}:assigned:{task.assigned_to}:{task.updated_at.isoformat()}",
                related_type="task",
                related_id=task.id,
            )
        if task.assigned_to is not None and task.assigned_to != current_user.id:
            create_notification(
                database,
                user_id=task.assigned_to,
                kind="task_assigned",
                title="A task was assigned to you",
                message=f"{current_user.name} assigned you '{task.title}' in {task.project.name}.",
                dedupe_key=f"task:{task.id}:assigned:{task.assigned_to}:{task.updated_at.isoformat()}",
                project_id=task.project_id,
                related_id=task.id,
                link=f"/projects/{task.project_id}?section=tasks",
            )
        database.commit()
        database.refresh(task)
    except SQLAlchemyError:
        database.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not create task",
        )
    return task


@router.get("/tasks", response_model=list[TaskResponse])
def list_tasks(
    limit: int | None = Query(None, ge=1, le=100),
    offset: int = Query(0, ge=0),
    task_status: str | None = Query(None, max_length=30),
    sort: Literal["id", "deadline", "newest"] = "id",
    mine_only: bool = Query(default=False),
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tasks = (
        database.query(Task)
        .join(Project, Project.id == Task.project_id)
        .outerjoin(ProjectMember, (ProjectMember.project_id == Project.id) & (ProjectMember.user_id == current_user.id))
        .filter(or_(Project.owner_id == current_user.id, ProjectMember.user_id == current_user.id))
    )
    if mine_only:
        tasks = tasks.filter(Task.assigned_to == current_user.id)
    if task_status:
        tasks = tasks.filter(Task.status == task_status)
    order = {"id": Task.id, "deadline": Task.deadline.asc().nullslast(), "newest": Task.id.desc()}
    return tasks.order_by(order[sort], Task.id).offset(offset).limit(limit).all()


@router.get("/tasks/{task_id}", response_model=TaskResponse)
def get_task(
    task_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _task_for_user(task_id, current_user, database)


@router.get("/projects/{project_id}/tasks", response_model=list[TaskResponse])
def list_project_tasks(
    project_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    return (
        database.query(Task)
        .filter(Task.project_id == project_id)
        .order_by(Task.id)
        .all()
    )


@router.put("/tasks/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: int,
    task_data: TaskUpdate,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = _task_for_user(task_id, current_user, database, write=True)
    update_data = task_data.model_dump(exclude_unset=True)
    if update_data.get("assigned_to") is not None:
        require_project_participant(task.project_id, update_data["assigned_to"], database)

    previous_assignee = task.assigned_to
    previous_status = task.status
    changed_fields = {
        field: value
        for field, value in update_data.items()
        if getattr(task, field) != value
    }
    for field, value in changed_fields.items():
        setattr(task, field, value)

    try:
        database.flush()
        update_project_progress(task.project_id, database)
        event_time = task.updated_at.isoformat()
        if task.assigned_to != previous_assignee and task.assigned_to is not None:
            record_activity(
                database,
                project_id=task.project_id,
                actor=current_user,
                event_type="task_assigned",
                description=f"assigned '{task.title}' to {task.assignee.name}",
                dedupe_key=f"task:{task.id}:assigned:{task.assigned_to}:{event_time}",
                related_type="task",
                related_id=task.id,
            )
        if task.assigned_to != previous_assignee and task.assigned_to is not None and task.assigned_to != current_user.id:
            create_notification(
                database,
                user_id=task.assigned_to,
                kind="task_assigned",
                title="A task was assigned to you",
                message=f"{current_user.name} assigned you '{task.title}' in {task.project.name}.",
                dedupe_key=f"task:{task.id}:assigned:{task.assigned_to}:{task.updated_at.isoformat()}",
                project_id=task.project_id,
                related_id=task.id,
                link=f"/projects/{task.project_id}?section=tasks",
            )
        if task.status != previous_status:
            completed = task.status == "completed"
            record_activity(
                database,
                project_id=task.project_id,
                actor=current_user,
                event_type="task_completed" if completed else "task_status_changed",
                description=(
                    f"completed task '{task.title}'"
                    if completed
                    else f"moved task '{task.title}' to {task.status.replace('_', ' ')}"
                ),
                dedupe_key=f"task:{task.id}:status:{event_time}",
                related_type="task",
                related_id=task.id,
            )
            notify_project_members(
                database,
                task.project,
                actor_id=current_user.id,
                kind="task_status_changed",
                title=f"Task moved to {task.status.replace('_', ' ')}",
                message=f"{current_user.name} updated '{task.title}' in {task.project.name}.",
                dedupe_key=(
                    f"task:{task.id}:status:{previous_status}:{task.status}:"
                    f"{event_time}"
                ),
                related_id=task.id,
                link=f"/projects/{task.project_id}?section=tasks",
            )
        non_assignment_status_fields = set(changed_fields) - {"assigned_to", "status"}
        if non_assignment_status_fields:
            changed_labels = ", ".join(field.replace("_", " ") for field in sorted(non_assignment_status_fields))
            record_activity(
                database,
                project_id=task.project_id,
                actor=current_user,
                event_type="task_updated",
                description=f"updated task '{task.title}' ({changed_labels})",
                dedupe_key=f"task:{task.id}:updated:{event_time}",
                related_type="task",
                related_id=task.id,
            )
        database.commit()
        database.refresh(task)
    except SQLAlchemyError:
        database.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update task",
        )
    return task


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = _task_for_user(task_id, current_user, database, write=True)
    try:
        project_id = task.project_id
        database.delete(task)
        database.flush()
        update_project_progress(project_id, database)
        database.commit()
    except SQLAlchemyError:
        database.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not delete task",
        )


class CommentInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    content: str = Field(min_length=1, max_length=2000)


@router.get("/tasks/{task_id}/comments")
def comments(task_id: int, database: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _task_for_user(task_id, current_user, database)
    rows = database.query(TaskComment, User.name).join(User, TaskComment.user_id == User.id).filter(
        TaskComment.task_id == task_id
    ).order_by(TaskComment.id)
    return [{"id": row.id, "author": name, "content": row.content,
             "created_at": serialize_utc(row.created_at)} for row, name in rows]


@router.post("/tasks/{task_id}/comments", status_code=201)
def comment(task_id: int, data: CommentInput, database: Session = Depends(get_db),
            current_user: User = Depends(get_current_user)):
    task = _task_for_user(task_id, current_user, database, write=True)
    row = TaskComment(task_id=task.id, user_id=current_user.id, content=data.content)
    database.add(row)
    database.flush()
    notify_project_members(
        database, task.project, actor_id=current_user.id, kind="task_comment",
        title="New task comment", message=f"{current_user.name} commented on {task.title}",
        dedupe_key=f"task-comment:{row.id}", related_id=task.id,
        link=f"/projects/{task.project_id}?section=tasks&thread={task.id}",
    )
    database.commit()
    return {"id": row.id}
