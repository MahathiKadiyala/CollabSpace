from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, field_serializer

from .timestamps import serialize_utc


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    created_at: datetime

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return serialize_utc(value)
