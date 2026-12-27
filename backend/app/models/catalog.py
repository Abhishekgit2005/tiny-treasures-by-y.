import uuid

from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.models.base import TimestampedDocument


class Category(TimestampedDocument):
    name: str
    slug: str
    description: str | None = None
    sort_order: int = 0
    is_active: bool = True

    class Settings:
        name = "categories"
        indexes = [
            IndexModel([("slug", ASCENDING)], unique=True, name="uniq_slug"),
            IndexModel([("name", ASCENDING)], unique=True, name="uniq_name", collation={"locale": "en", "strength": 2}),
            IndexModel([("sort_order", ASCENDING)], name="sort_idx"),
        ]


class ProductImage(BaseModel):
    url: str
    public_id: str  # Cloudinary public id, needed to delete the asset later


class Variant(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    name: str  # e.g. "A5 / Frame: Oak"
    price_adjustment: int = 0  # paise added to the base price (may be negative)


class Product(TimestampedDocument):
    """All money values are integers in paise (1/100 INR) to avoid float rounding errors
    and to match what payment gateways such as Razorpay expect."""

    name: str
    slug: str
    description: str = ""
    price: int
    compare_at_price: int | None = None
    category_id: PydanticObjectId | None = None
    images: list[ProductImage] = Field(default_factory=list)
    variants: list[Variant] = Field(default_factory=list)
    stock: int = 0
    low_stock_threshold: int = 5
    sku: str | None = None
    tags: list[str] = Field(default_factory=list)
    is_featured: bool = False
    is_active: bool = True

    class Settings:
        name = "products"
        indexes = [
            IndexModel([("slug", ASCENDING)], unique=True, name="uniq_slug"),
            IndexModel([("category_id", ASCENDING), ("is_active", ASCENDING)], name="category_active_idx"),
            IndexModel([("is_featured", ASCENDING), ("is_active", ASCENDING)], name="featured_idx"),
            IndexModel([("created_at", DESCENDING)], name="recent_idx"),
            IndexModel([("price", ASCENDING)], name="price_idx"),
            IndexModel([("stock", ASCENDING)], name="stock_idx"),
        ]
