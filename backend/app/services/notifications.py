from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models.notification import Notification
from ..models.project import Project
from ..models.project_member import ProjectMember


def create_notification(
    database: Session,
    *,
    user_id: int,
    kind: str,
    title: str,
    message: str,
    dedupe_key: str,
    project_id: int | None = None,
    related_id: int | None = None,
    link: str | None = None,
):
    existing = database.query(Notification.id).filter_by(
        user_id=user_id,
        dedupe_key=dedupe_key,
    ).first()
    if existing is not None:
        return None

    notification = Notification(
        user_id=user_id,
        project_id=project_id,
        kind=kind,
        title=title,
        message=message,
        dedupe_key=dedupe_key,
        related_id=related_id,
        link=link,
    )
    try:
        with database.begin_nested():
            database.add(notification)
            database.flush([notification])
    except IntegrityError:
        existing = database.query(Notification.id).filter_by(
            user_id=user_id,
            dedupe_key=dedupe_key,
        ).first()
        if existing is not None:
            return None
        raise
    return notification


def notify_project_members(
    database: Session,
    project: Project,
    *,
    actor_id: int,
    kind: str,
    title: str,
    message: str,
    dedupe_key: str,
    related_id: int | None = None,
    link: str | None = None,
):
    recipient_ids = {
        row[0]
        for row in database.query(ProjectMember.user_id)
        .filter(ProjectMember.project_id == project.id)
        .all()
    }
    recipient_ids.add(project.owner_id)
    recipient_ids.discard(actor_id)

    for recipient_id in recipient_ids:
        create_notification(
            database,
            user_id=recipient_id,
            kind=kind,
            title=title,
            message=message,
            dedupe_key=dedupe_key,
            project_id=project.id,
            related_id=related_id,
            link=link or f"/projects/{project.id}",
        )
