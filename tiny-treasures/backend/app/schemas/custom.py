from beanie import PydanticObjectId
from pydantic import BaseModel, Field, computed_field

from app.models.custom import CustomStatus
from app.schemas.catalog import ImageOut
from app.schemas.common import ORMModel
from app.utils import UTCDatetime


class QuoteIn(BaseModel):
    price: int = Field(gt=0, le=1_000_000_00, description="Price of the piece in paise")
    delivery_charge: int = Field(default=0, ge=0, le=10_000_00)
    note: str | None = Field(default=None, max_length=500)
    ready_in_days: int | None = Field(default=None, ge=1, le=365)


class RejectIn(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


class AcceptIn(BaseModel):
    address_id: str
    note: str | None = Field(default=None, max_length=500)


class QuoteOut(ORMModel):
    price: int
    delivery_charge: int
    note: str | None
    ready_in_days: int | None
    quoted_at: UTCDatetime

    @computed_field
    @property
    def total(self) -> int:
        return self.price + self.delivery_charge


class CustomEventOut(ORMModel):
    status: CustomStatus
    at: UTCDatetime
    note: str | None
    by: str


class CustomRequestOut(ORMModel):
    id: PydanticObjectId
    request_number: str
    customer_name: str
    customer_email: str
    customer_phone: str | None
    category: str
    item: str
    size: str | None
    options: list[str]
    details: str
    reference_images: list[ImageOut]
    budget: int | None
    needed_by: str | None
    status: CustomStatus
    quote: QuoteOut | None
    order_id: PydanticObjectId | None
    reject_reason: str | None
    history: list[CustomEventOut]
    created_at: UTCDatetime
    updated_at: UTCDatetime
