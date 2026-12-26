from datetime import datetime
from typing import Literal

from pydantic import AliasPath, BaseModel, ConfigDict, EmailStr, Field, field_serializer, field_validator

from .timestamps import serialize_utc


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: int = Field(gt=0)
    content: str = Field(min_length=1, max_length=10000)

    @field_validator("content", mode="before")
    @classmethod
    def trim_content(cls, value):
        return value.strip() if isinstance(value, str) else value


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    user_id: int
    content: str
    created_at: datetime
    sender_name: str = Field(validation_alias=AliasPath("user", "name"))

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return serialize_utc(value)


class NoteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=50000)

    @field_validator("title", mode="before")
    @classmethod
    def trim_title(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("content", mode="before")
    @classmethod
    def trim_content(cls, value):
        return value.strip() if isinstance(value, str) else value


class NoteUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    content: str | None = Field(default=None, min_length=1, max_length=50000)

    @field_validator("title", "content", mode="before")
    @classmethod
    def validate_non_null_text(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value.strip() if isinstance(value, str) else value


class NoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    user_id: int
    title: str
    content: str
    created_at: datetime
    updated_at: datetime
    creator_name: str = Field(validation_alias=AliasPath("user", "name"))

    @field_serializer("created_at", "updated_at")
    def serialize_note_timestamps(self, value: datetime) -> str:
        return serialize_utc(value)


class AnnouncementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=50000)

    @field_validator("title", "content", mode="before")
    @classmethod
    def trim_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class AnnouncementUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    content: str | None = Field(default=None, min_length=1, max_length=50000)

    @field_validator("title", "content", mode="before")
    @classmethod
    def validate_non_null_text(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value.strip() if isinstance(value, str) else value


class AnnouncementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    user_id: int
    title: str
    content: str
    created_at: datetime
    creator_name: str = Field(validation_alias=AliasPath("user", "name"))

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return serialize_utc(value)


class ProjectMemberCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: int = Field(gt=0)
    user_id: int = Field(gt=0)
    role: Literal["member", "viewer"] = "member"

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class ProjectMemberUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["member", "viewer"]

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class ProjectMemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    user_id: int
    role: str
    joined_at: datetime
    name: str = Field(validation_alias=AliasPath("user", "name"))
    email: str = Field(validation_alias=AliasPath("user", "email"))

    @field_serializer("joined_at")
    def serialize_joined_at(self, value: datetime) -> str:
        return serialize_utc(value)


class ProjectInvitationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    role: Literal["member", "viewer"] = "member"

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class ProjectInvitationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    user_id: int
    invited_by_id: int
    role: str
    status: str
    created_at: datetime
    invitee_email: str = Field(validation_alias=AliasPath("invitee", "email"))
    project_name: str = Field(validation_alias=AliasPath("project", "name"))
    inviter_name: str = Field(validation_alias=AliasPath("inviter", "name"))

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return serialize_utc(value)
