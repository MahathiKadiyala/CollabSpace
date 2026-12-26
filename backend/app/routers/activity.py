from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies.auth import get_current_user, require_project_access
from ..models.project_activity import ProjectActivity
from ..models.user import User
from ..schemas.activity import ProjectActivityPage

router = APIRouter(prefix="/api/projects", tags=["project activity"])


@router.get("/{project_id}/activity", response_model=ProjectActivityPage)
def list_project_activity(
    project_id: int,
    limit: int = Query(default=30, ge=1, le=100),
    before_id: int | None = Query(default=None, gt=0),
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_access(project_id, current_user, database)
    query = database.query(ProjectActivity).filter(ProjectActivity.project_id == project_id)
    if before_id is not None:
        query = query.filter(ProjectActivity.id < before_id)

    rows = (
        query.order_by(ProjectActivity.created_at.desc(), ProjectActivity.id.desc())
        .limit(limit + 1)
        .all()
    )
    has_more = len(rows) > limit
    page_rows = rows[:limit]
    return {
        "items": list(reversed(page_rows)),
        "next_cursor": page_rows[-1].id if page_rows else None,
        "has_more": has_more,
    }
