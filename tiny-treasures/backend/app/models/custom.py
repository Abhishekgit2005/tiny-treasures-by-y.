from datetime import datetime
from enum import Enum

from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.models.base import TimestampedDocument
from app.models.catalog import ProductImage
from app.utils import utcnow


class CustomStatus(str, Enum):
    submitted = "submitted"  # waiting for the owner to look at it and quote a price
    quoted = "quoted"  # the owner sent a price; waiting for the customer
    accepted = "accepted"  # the customer accepted and an order was created
    declined = "declined"  # the customer said no to the quote
    rejected = "rejected"  # the owner cannot make it
    withdrawn = "withdrawn"  # the customer cancelled the request


class Quote(BaseModel):
    price: int  # paise, for the piece itself
    delivery_charge: int  # paise
    note: str | None = None
    ready_in_days: int | None = None
    quoted_at: datetime = Field(default_factory=utcnow)


class CustomEvent(BaseModel):
    status: CustomStatus
    at: datetime = Field(default_factory=utcnow)
    note: str | None = None
    by: str = "system"


class CustomRequest(TimestampedDocument):
    request_number: str
    user_id: PydanticObjectId
    customer_name: str
    customer_email: str
    customer_phone: str | None = None
    category: str
    item: str
    size: str | None = None
    options: list[str] = Field(default_factory=list)  # names of the extras from the price list
    details: str  # name to write, colours, the idea
    reference_images: list[ProductImage] = Field(default_factory=list)
    budget: int | None = None  # paise
    needed_by: str | None = None
    status: CustomStatus = CustomStatus.submitted
    quote: Quote | None = None
    order_id: PydanticObjectId | None = None
    history: list[CustomEvent] = Field(default_factory=list)
    reject_reason: str | None = None

    class Settings:
        name = "custom_requests"
        indexes = [
            IndexModel([("request_number", ASCENDING)], unique=True, name="uniq_request_number"),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_requests_idx"),
            IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="request_status_idx"),
        ]
