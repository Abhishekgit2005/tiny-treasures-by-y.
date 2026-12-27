import re

from beanie import PydanticObjectId
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.user import Role
from app.schemas.common import ORMModel
from app.security import validate_password_strength
from app.utils import UTCDatetime

_PHONE_RE = re.compile(r"^\+?[0-9][0-9 \-]{6,17}$")


def _clean_phone(v: str | None) -> str | None:
    if v is None or v.strip() == "":
        return None
    v = v.strip()
    if not _PHONE_RE.match(v):
        raise ValueError("Enter a valid phone number")
    return v


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str
    phone: str | None = None

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return validate_password_strength(v)

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return _clean_phone(v)

    # NOTE: there is deliberately no `role` field. Public sign-up can only ever create customers.


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AdminCredentialsIn(BaseModel):
    """Owner changes their own sign-in email and/or password. The current password is always required."""
    current_password: str = Field(min_length=1, max_length=128)
    new_email: EmailStr | None = None
    new_password: str | None = None

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v: str | None) -> str | None:
        return validate_password_strength(v) if v else None

    @model_validator(mode="after")
    def _something_to_change(self):
        if not self.new_email and not self.new_password:
            raise ValueError("Enter a new email, a new password, or both")
        return self


class AddressIn(BaseModel):
    label: str = Field(default="Home", max_length=30)
    full_name: str = Field(min_length=2, max_length=80)
    phone: str
    line1: str = Field(min_length=3, max_length=160)
    line2: str | None = Field(default=None, max_length=160)
    landmark: str | None = Field(default=None, max_length=120)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    postal_code: str = Field(min_length=4, max_length=10, pattern=r"^[A-Za-z0-9 \-]+$")
    country: str = Field(default="India", max_length=60)
    is_default: bool = False

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        v = _clean_phone(v)
        if v is None:
            raise ValueError("Phone number is required")
        return v


class AddressOut(ORMModel):
    id: str
    label: str
    full_name: str
    phone: str
    line1: str
    line2: str | None
    landmark: str | None
    city: str
    state: str
    postal_code: str
    country: str
    is_default: bool


class UserOut(ORMModel):
    id: PydanticObjectId
    name: str
    email: EmailStr
    phone: str | None
    role: Role
    addresses: list[AddressOut]
    created_at: UTCDatetime


class TokenOut(BaseModel):
    access_token: str  # also set as an HttpOnly cookie; returned so Swagger "Authorize" works
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    phone: str | None = None

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return _clean_phone(v)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return validate_password_strength(v)
