import uuid
from enum import Enum

from pydantic import BaseModel, Field
from pymongo import ASCENDING, IndexModel

from app.models.base import TimestampedDocument


class Role(str, Enum):
    customer = "customer"
    admin = "admin"


class Address(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    label: str = "Home"
    full_name: str
    phone: str
    line1: str
    line2: str | None = None
    landmark: str | None = None
    city: str
    state: str
    postal_code: str
    country: str = "India"
    is_default: bool = False


class User(TimestampedDocument):
    name: str
    email: str
    password_hash: str
    role: Role = Role.customer
    phone: str | None = None
    addresses: list[Address] = Field(default_factory=list)
    is_active: bool = True
    # Bumped when the owner changes email/password: every older sign-in token stops working.
    token_epoch: int = 0

    class Settings:
        name = "users"
        indexes = [
            IndexModel([("email", ASCENDING)], unique=True, name="uniq_email"),
            IndexModel([("role", ASCENDING)], name="role_idx"),
            # Database-level guarantee that only ONE admin document can ever exist.
            IndexModel(
                [("role", ASCENDING)],
                unique=True,
                name="single_admin",
                partialFilterExpression={"role": "admin"},
            ),
            IndexModel([("created_at", ASCENDING)], name="created_idx"),
        ]
