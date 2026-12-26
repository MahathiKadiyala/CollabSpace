from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func

from .live import publish
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies.auth import get_current_user
from ..models.notification import Notification
from ..models.user import User
from ..schemas.notification import NotificationResponse, UnreadNotificationCount

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


def _utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


@router.get("", response_model=list[NotificationResponse])
def list_notifications(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        database.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .offset(offset).limit(limit)
        .all()
    )


@router.get("/unread-count", response_model=UnreadNotificationCount)
def unread_count(
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    count = database.query(func.count(Notification.id)).filter(
        Notification.user_id == current_user.id,
        Notification.is_read.is_(False),
    ).scalar()
    return {"unread_count": count or 0}


@router.post("/read-all", status_code=status.HTTP_200_OK)
def mark_all_read(
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = _utc_now()
    updated = (
        database.query(Notification)
        .filter(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
        .update(
            {Notification.is_read: True, Notification.read_at: now},
            synchronize_session=False,
        )
    )
    database.commit()
    publish(("notifications", current_user.id), "refresh")
    return {"updated": updated}


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
def mark_read(
    notification_id: int,
    database: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    notification = database.query(Notification).filter(
        Notification.id == notification_id,
        Notification.user_id == current_user.id,
    ).first()
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if not notification.is_read:
        notification.is_read = True
        notification.read_at = _utc_now()
        database.commit()
        database.refresh(notification)
    return notification
