import uuid
from datetime import datetime
from enum import Enum

from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.models.base import TimestampedDocument
from app.models.user import Address
from app.utils import utcnow


# ------------------------------------------------------------------ cart
class CartItem(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    product_id: PydanticObjectId
    variant_id: str | None = None
    quantity: int = Field(ge=1)


class Cart(TimestampedDocument):
    user_id: PydanticObjectId
    items: list[CartItem] = Field(default_factory=list)

    class Settings:
        name = "carts"
        indexes = [IndexModel([("user_id", ASCENDING)], unique=True, name="uniq_user_cart")]


# ----------------------------------------------------------------- order
class OrderStatus(str, Enum):
    pending = "pending"
    confirmed = "confirmed"
    processing = "processing"
    shipped = "shipped"
    delivered = "delivered"
    cancelled = "cancelled"


class PaymentMethod(str, Enum):
    upi = "upi"  # customer pays the owner's UPI ID, then sends the transaction reference; the owner verifies it
    # razorpay = "razorpay"   # <- add when a gateway account exists (see app/services/payments.py)


class PaymentStatus(str, Enum):
    pending = "pending"  # waiting for the customer to pay
    submitted = "submitted"  # customer sent a transaction reference; waiting for the owner to check it
    paid = "paid"  # the owner confirmed the money arrived
    failed = "failed"  # the owner could not find the payment
    refund_pending = "refund_pending"  # a paid order was cancelled; the money must go back
    refunded = "refunded"
    cancelled = "cancelled"  # cancelled before anything was paid


class OrderItem(BaseModel):
    product_id: PydanticObjectId | None = None  # None for a line created from a custom request (no stock)
    name: str
    image_url: str | None = None
    variant_id: str | None = None
    variant_name: str | None = None
    unit_price: int  # paise, snapshot at order time
    quantity: int
    line_total: int  # paise


class Payment(BaseModel):
    method: PaymentMethod = PaymentMethod.upi
    status: PaymentStatus = PaymentStatus.pending
    provider: str = "upi_manual"
    provider_order_id: str | None = None  # gateway order id (e.g. Razorpay order_id)
    provider_payment_id: str | None = None
    reference: str | None = None  # UPI transaction id (UTR) typed in by the customer
    submitted_at: datetime | None = None
    paid_at: datetime | None = None


class StatusEvent(BaseModel):
    status: OrderStatus
    at: datetime = Field(default_factory=utcnow)
    note: str | None = None
    by: str = "system"  # "customer" | "admin" | "system"


class Order(TimestampedDocument):
    order_number: str
    user_id: PydanticObjectId
    customer_name: str
    customer_email: str
    items: list[OrderItem]
    shipping_address: Address
    subtotal: int
    delivery_charge: int
    total: int
    currency: str = "INR"
    payment: Payment = Field(default_factory=Payment)
    status: OrderStatus = OrderStatus.pending
    status_history: list[StatusEvent] = Field(default_factory=list)
    customer_note: str | None = None
    cancel_reason: str | None = None
    stock_restored: bool = False
    payment_due_at: datetime | None = None  # unpaid orders are cancelled (and stock released) after this
    custom_request_id: PydanticObjectId | None = None

    class Settings:
        name = "orders"
        indexes = [
            IndexModel([("order_number", ASCENDING)], unique=True, name="uniq_order_number"),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_orders_idx"),
            IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_idx"),
            IndexModel([("payment.status", ASCENDING)], name="payment_status_idx"),
            IndexModel([("created_at", DESCENDING)], name="created_idx"),
        ]


# -------------------------------------------------------------- settings
class SocialLinks(BaseModel):
    instagram: str | None = None
    facebook: str | None = None
    pinterest: str | None = None
    whatsapp: str | None = None
    youtube: str | None = None


class StoreSettings(TimestampedDocument):
    key: str = "store"  # singleton
    business_name: str = "Tiny Treasures by Y"
    tagline: str = "Made from scraps. Made with heart."
    description: str = (
        "Tiny Treasures is all about small, cute, artistic things made by hand from raw materials and "
        "humble scraps. Every bead, brushstroke and clay curve is made one piece at a time, so no two "
        "treasures are ever exactly alike. Most pieces can be customised with a name, your favourite "
        "colours, or your own idea."
    )
    contact_email: str | None = "tinytreasuresbyy@gmail.com"
    contact_phone: str | None = "+91 92033 29997"
    address: str | None = "Nagda, Dhar, Madhya Pradesh, India"
    delivery_charge: int = 0  # paise
    free_delivery_threshold: int | None = None  # paise; orders >= this ship free
    social_links: SocialLinks = Field(
        default_factory=lambda: SocialLinks(
            instagram="https://www.instagram.com/tinytreasures.by.y", whatsapp="919203329997"
        )
    )
    # Online payment (UPI). The owner fills these in from the dashboard; checkout stays closed until then.
    upi_id: str | None = None
    upi_payee_name: str | None = None
    payment_instructions: str | None = None
    payment_window_hours: int = 24
    hero_product_ids: list[str] = []  # up to 3 products shown in the home page picture stack

    class Settings:
        name = "store_settings"
        indexes = [IndexModel([("key", ASCENDING)], unique=True, name="uniq_key")]


# ---------------------------------------------------------- revoked JWTs
class RevokedToken(TimestampedDocument):
    jti: str
    expires_at: datetime

    class Settings:
        name = "revoked_tokens"
        indexes = [
            IndexModel([("jti", ASCENDING)], unique=True, name="uniq_jti"),
            # MongoDB removes the document automatically once the token would have expired anyway.
            IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_expires"),
        ]
