from beanie import PydanticObjectId
from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import ORMModel
from app.utils import UTCDatetime

MAX_PRICE = 10_000_000_00  # ₹1 crore in paise, sanity cap


# ------------------------------------------------------------ categories
class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    description: str | None = Field(default=None, max_length=500)
    sort_order: int = 0
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def _strip(cls, v):
        return v.strip()


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=60)
    description: str | None = Field(default=None, max_length=500)
    sort_order: int | None = None
    is_active: bool | None = None


class CategoryOut(ORMModel):
    id: PydanticObjectId
    name: str
    slug: str
    description: str | None
    sort_order: int
    is_active: bool
    product_count: int = 0


class CategoryRef(BaseModel):
    id: PydanticObjectId
    name: str
    slug: str


# -------------------------------------------------------------- products
class VariantIn(BaseModel):
    id: str | None = None  # keep the id when editing an existing variant
    name: str = Field(min_length=1, max_length=80)
    price_adjustment: int = Field(default=0, ge=-MAX_PRICE, le=MAX_PRICE)


class VariantOut(ORMModel):
    id: str
    name: str
    price_adjustment: int


class ImageOut(ORMModel):
    url: str
    public_id: str


class ProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=5000)
    price: int = Field(gt=0, le=MAX_PRICE, description="Price in paise (₹1 = 100)")
    compare_at_price: int | None = Field(default=None, gt=0, le=MAX_PRICE)
    category_id: PydanticObjectId | None = None
    variants: list[VariantIn] = Field(default_factory=list, max_length=30)
    stock: int = Field(default=0, ge=0, le=1_000_000)
    low_stock_threshold: int = Field(default=5, ge=0, le=10_000)
    sku: str | None = Field(default=None, max_length=40)
    tags: list[str] = Field(default_factory=list, max_length=15)
    is_featured: bool = False
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def _strip(cls, v):
        return v.strip()

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return [t.strip().lower()[:30] for t in v if t.strip()]

    @model_validator(mode="after")
    def _compare_price(self):
        if self.compare_at_price is not None and self.compare_at_price <= self.price:
            raise ValueError("compare_at_price must be higher than price")
        return self


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=5000)
    price: int | None = Field(default=None, gt=0, le=MAX_PRICE)
    compare_at_price: int | None = Field(default=None, gt=0, le=MAX_PRICE)
    clear_compare_at_price: bool = False
    category_id: PydanticObjectId | None = None
    clear_category: bool = False
    variants: list[VariantIn] | None = Field(default=None, max_length=30)
    stock: int | None = Field(default=None, ge=0, le=1_000_000)
    low_stock_threshold: int | None = Field(default=None, ge=0, le=10_000)
    sku: str | None = Field(default=None, max_length=40)
    tags: list[str] | None = Field(default=None, max_length=15)
    is_featured: bool | None = None
    is_active: bool | None = None

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return None if v is None else [t.strip().lower()[:30] for t in v if t.strip()]


class StockUpdate(BaseModel):
    stock: int | None = Field(default=None, ge=0, le=1_000_000)
    delta: int | None = Field(default=None, ge=-1_000_000, le=1_000_000)

    @model_validator(mode="after")
    def _one(self):
        if (self.stock is None) == (self.delta is None):
            raise ValueError("Provide exactly one of 'stock' or 'delta'")
        return self


class ImageReorder(BaseModel):
    public_ids: list[str]


class ProductOut(BaseModel):
    id: PydanticObjectId
    name: str
    slug: str
    description: str
    price: int
    compare_at_price: int | None
    category: CategoryRef | None
    images: list[ImageOut]
    variants: list[VariantOut]
    stock: int
    low_stock_threshold: int
    availability: str  # in_stock | low_stock | out_of_stock
    sku: str | None
    tags: list[str]
    is_featured: bool
    is_active: bool
    created_at: UTCDatetime
    updated_at: UTCDatetime


class InventoryRow(BaseModel):
    id: PydanticObjectId
    name: str
    sku: str | None
    image_url: str | None
    category_name: str | None
    stock: int
    low_stock_threshold: int
    availability: str
    is_active: bool
