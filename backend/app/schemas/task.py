from datetime import date, datetime

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator

from .timestamps import serialize_utc


TASK_STATUSES = {"todo", "in_progress", "review", "completed"}
TASK_PRIORITIES = {"low", "medium", "high", "urgent"}


def _normalize_choice(value, allowed):
    if isinstance(value, str):
        normalized = value.strip().lower().replace(" ", "_")
        return normalized if normalized in allowed else normalized
    return value


class ChecklistItem(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    text: str = Field(min_length=1, max_length=160)
    done: bool = False


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: int = Field(gt=0)
    assigned_to: int | None = Field(default=None, gt=0)
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    status: Literal["todo", "in_progress", "review", "completed"] = "todo"
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    deadline: date | None = None
    checklist: list[ChecklistItem] = Field(default_factory=list, max_length=50)

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value):
        return _normalize_choice(value, TASK_STATUSES)

    @field_validator("priority", mode="before")
    @classmethod
    def normalize_priority(cls, value):
        return _normalize_choice(value, TASK_PRIORITIES)


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assigned_to: int | None = Field(default=None, gt=0)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    status: Literal["todo", "in_progress", "review", "completed"] | None = None
    priority: Literal["low", "medium", "high", "urgent"] | None = None
    deadline: date | None = None
    checklist: list[ChecklistItem] = Field(default_factory=list, max_length=50)

    @field_validator("title", mode="before")
    @classmethod
    def reject_null_title(cls, value):
        if value is None:
            raise ValueError("Title cannot be null")
        return value.strip() if isinstance(value, str) else value

    @field_validator("status", "priority", mode="before")
    @classmethod
    def reject_null_choices(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value):
        return _normalize_choice(value, TASK_STATUSES)

    @field_validator("priority", mode="before")
    @classmethod
    def normalize_priority(cls, value):
        return _normalize_choice(value, TASK_PRIORITIES)


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    assigned_to: int | None
    title: str
    description: str | None
    status: str
    priority: str
    deadline: date | None
    checklist: list[ChecklistItem] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def serialize_timestamps(self, value: datetime) -> str:
        return serialize_utc(value)
