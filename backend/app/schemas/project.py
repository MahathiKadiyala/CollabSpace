from datetime import date, datetime

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator, model_validator

from .timestamps import serialize_utc


class ProjectBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=10000)
    type: str = Field(default="Project", min_length=1, max_length=50)
    category: str = Field(default="General", min_length=1, max_length=80)
    start_date: date | None = None
    deadline: date | None = None
    status: Literal["planning", "active", "in_progress", "on_hold", "completed"] = "planning"

    @field_validator("name", "category", mode="before")
    @classmethod
    def trim_required_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value):
        return value.strip().lower().replace(" ", "_") if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_project_dates(self):
        if self.start_date and self.deadline and self.start_date > self.deadline:
            raise ValueError("Start date must be on or before the deadline")
        return self


class ProjectCreate(ProjectBase):
    pass


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=10000)
    type: str | None = Field(default=None, min_length=1, max_length=50)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    start_date: date | None = None
    deadline: date | None = None
    status: Literal["planning", "active", "in_progress", "on_hold", "completed"] | None = None

    @field_validator("name", "category", mode="before")
    @classmethod
    def normalize_optional_text(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value.strip() if isinstance(value, str) else value

    @field_validator("type", mode="before")
    @classmethod
    def reject_null_type(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value.strip() if isinstance(value, str) else value

    @field_validator("status", mode="before")
    @classmethod
    def normalize_optional_status(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value.strip().lower().replace(" ", "_") if isinstance(value, str) else value


class ProjectOwnerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str


class ProjectResponse(ProjectBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    created_at: datetime
    progress: int = Field(ge=0, le=100)
    owner: ProjectOwnerResponse

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return serialize_utc(value)
