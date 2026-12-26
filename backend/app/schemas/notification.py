from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_serializer

from .timestamps import serialize_utc


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    project_id: int | None
    kind: str
    title: str
    message: str
    related_id: int | None
    link: str | None
    is_read: bool
    created_at: datetime
    read_at: datetime | None

    @field_serializer("created_at", "read_at")
    def serialize_timestamps(self, value: datetime | None) -> str | None:
        return serialize_utc(value)


class UnreadNotificationCount(BaseModel):
    unread_count: int
