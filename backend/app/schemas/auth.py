from datetime import datetime

from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
    model_validator,
)

from .user import UserResponse


DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class SignupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: DisplayName
    email: EmailStr
    password: SecretStr = Field(min_length=12, max_length=128)
    confirm_password: SecretStr = Field(min_length=12, max_length=128)

    @field_validator("password", "confirm_password")
    @classmethod
    def reject_blank_password(cls, value):
        if not value.get_secret_value().strip():
            raise ValueError("Password cannot contain only whitespace")
        return value

    @model_validator(mode="after")
    def passwords_match(self):
        if self.password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Passwords do not match")
        return self


class LoginRequest(BaseModel):
    code: str | None = Field(None, max_length=32)
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: SecretStr = Field(min_length=1, max_length=128)


class AuthSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user: UserResponse
    expires_at: datetime


class RefreshResponse(AuthSessionResponse):
    csrf_token: str


class CsrfResponse(BaseModel):
    csrf_token: str
