from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models.project_activity import ProjectActivity
from ..models.user import User


def record_activity(
    database: Session,
    *,
    project_id: int,
    actor: User,
    event_type: str,
    description: str,
    dedupe_key: str,
    related_type: str | None = None,
    related_id: int | None = None,
):
    existing = database.query(ProjectActivity.id).filter_by(
        project_id=project_id,
        dedupe_key=dedupe_key,
    ).first()
    if existing is not None:
        return None

    activity = ProjectActivity(
        project_id=project_id,
        actor_id=actor.id,
        actor_name=actor.name,
        event_type=event_type,
        description=description,
        related_type=related_type,
        related_id=related_id,
        dedupe_key=dedupe_key,
    )
    try:
        with database.begin_nested():
            database.add(activity)
            database.flush([activity])
    except IntegrityError:
        existing = database.query(ProjectActivity.id).filter_by(
            project_id=project_id,
            dedupe_key=dedupe_key,
        ).first()
        if existing is not None:
            return None
        raise
    return activity
