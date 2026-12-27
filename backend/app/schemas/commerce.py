from beanie import PydanticObjectId
from pydantic import BaseModel, Field

from app.models.commerce import OrderStatus, PaymentMethod, PaymentStatus
from app.schemas.common import ORMModel
from app.schemas.user import AddressOut
from app.utils import UTCDatetime


# ------------------------------------------------------------------ cart
class CartAddIn(BaseModel):
    product_id: PydanticObjectId
    variant_id: str | None = None
    quantity: int = Field(default=1, ge=1, le=99)


class CartQuantityIn(BaseModel):
    quantity: int = Field(ge=1, le=99)


class CartLineOut(BaseModel):
    id: str
    product_id: PydanticObjectId
    slug: str | None
    name: str
    image_url: str | None
    variant_id: str | None
    variant_name: str | None
    unit_price: int
    quantity: int
    line_total: int
    available_stock: int
    issue: str | None = None  # e.g. "Only 2 left" / "No longer available"


class CartOut(BaseModel):
    items: list[CartLineOut]
    item_count: int
    subtotal: int
    delivery_charge: int
    total: int
    free_delivery_threshold: int | None
    has_issues: bool


# ---------------------------------------------------------------- orders
class OrderCreateIn(BaseModel):
    address_id: str
    payment_method: PaymentMethod = PaymentMethod.upi
    note: str | None = Field(default=None, max_length=500)


class CancelIn(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


class PaymentReferenceIn(BaseModel):
    reference: str = Field(min_length=6, max_length=40)


class OrderItemOut(ORMModel):
    product_id: PydanticObjectId | None = None
    name: str
    image_url: str | None
    variant_name: str | None
    unit_price: int
    quantity: int
    line_total: int


class PaymentOut(ORMModel):
    method: PaymentMethod
    status: PaymentStatus
    reference: str | None = None
    submitted_at: UTCDatetime | None = None
    paid_at: UTCDatetime | None


class StatusEventOut(ORMModel):
    status: OrderStatus
    at: UTCDatetime
    note: str | None
    by: str


class OrderOut(ORMModel):
    id: PydanticObjectId
    order_number: str
    customer_name: str
    customer_email: str
    items: list[OrderItemOut]
    shipping_address: AddressOut
    subtotal: int
    delivery_charge: int
    total: int
    currency: str
    payment: PaymentOut
    status: OrderStatus
    status_history: list[StatusEventOut]
    customer_note: str | None
    cancel_reason: str | None
    can_cancel: bool = False
    payment_due_at: UTCDatetime | None = None
    custom_request_id: PydanticObjectId | None = None
    created_at: UTCDatetime
    updated_at: UTCDatetime


class OrderSummaryOut(ORMModel):
    id: PydanticObjectId
    order_number: str
    customer_name: str
    customer_email: str
    item_count: int
    total: int
    status: OrderStatus
    payment_status: PaymentStatus
    payment_method: PaymentMethod
    created_at: UTCDatetime


class AdminStatusIn(BaseModel):
    status: OrderStatus
    note: str | None = Field(default=None, max_length=300)


class AdminPaymentIn(BaseModel):
    status: PaymentStatus
    note: str | None = Field(default=None, max_length=300)


# -------------------------------------------------------------- settings
class SocialLinksIO(BaseModel):
    instagram: str | None = Field(default=None, max_length=200)
    facebook: str | None = Field(default=None, max_length=200)
    pinterest: str | None = Field(default=None, max_length=200)
    whatsapp: str | None = Field(default=None, max_length=200)
    youtube: str | None = Field(default=None, max_length=200)


class StoreSettingsIn(BaseModel):
    business_name: str = Field(min_length=2, max_length=80)
    tagline: str = Field(default="", max_length=140)
    description: str = Field(default="", max_length=1500)
    contact_email: str | None = Field(default=None, max_length=120)
    contact_phone: str | None = Field(default=None, max_length=30)
    address: str | None = Field(default=None, max_length=300)
    upi_id: str | None = Field(default=None, max_length=80, pattern=r"^[A-Za-z0-9._\-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$")
    upi_payee_name: str | None = Field(default=None, max_length=80)
    payment_instructions: str | None = Field(default=None, max_length=500)
    payment_window_hours: int = Field(default=24, ge=1, le=168)
    hero_product_ids: list[str] = Field(default_factory=list, max_length=3)
    delivery_charge: int = Field(default=0, ge=0, le=10_000_00)
    free_delivery_threshold: int | None = Field(default=None, ge=0, le=100_000_00)
    social_links: SocialLinksIO = Field(default_factory=SocialLinksIO)


class StoreSettingsOut(StoreSettingsIn):
    pass
