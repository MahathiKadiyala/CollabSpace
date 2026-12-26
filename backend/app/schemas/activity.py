from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_serializer

from .timestamps import serialize_utc


class ProjectActivityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    actor_id: int | None
    actor_name: str
    event_type: str
    description: str
    related_type: str | None
    related_id: int | None
    created_at: datetime

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return serialize_utc(value)


class ProjectActivityPage(BaseModel):
    items: list[ProjectActivityResponse]
    next_cursor: int | None
    has_more: bool
