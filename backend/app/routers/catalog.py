from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from app.models import Category, Product
from app.schemas.catalog import CategoryOut, ProductOut
from app.schemas.common import Page, paginate_meta
from app.schemas.commerce import StoreSettingsOut
from app.services.catalog import products_out
from app.services.store import get_store_settings, settings_out
from app.utils import escape_regex, parse_oid

router = APIRouter(tags=["Storefront"])

SORTS = {
    "newest": [("created_at", -1)],
    "price_asc": [("price", 1), ("created_at", -1)],
    "price_desc": [("price", -1), ("created_at", -1)],
    "name": [("name", 1)],
}


@router.get("/settings", response_model=StoreSettingsOut, summary="Public store settings (brand, contact, social links)")
async def public_settings():
    return settings_out(await get_store_settings())


@router.get("/categories", response_model=list[CategoryOut])
async def list_categories():
    cats = await Category.find(Category.is_active == True).sort("sort_order", "name").to_list()  # noqa: E712
    counts = {
        r["_id"]: r["n"]
        for r in await Product.aggregate(
            [{"$match": {"is_active": True}}, {"$group": {"_id": "$category_id", "n": {"$sum": 1}}}]
        ).to_list()
    }
    return [CategoryOut(**c.model_dump(), product_count=counts.get(c.id, 0)) for c in cats]


@router.get("/products", response_model=Page[ProductOut], summary="Search, filter and sort products")
async def list_products(
    q: str | None = Query(None, max_length=80, description="Search name, description and tags"),
    category: str | None = Query(None, description="Category slug"),
    min_price: int | None = Query(None, ge=0, description="Paise"),
    max_price: int | None = Query(None, ge=0, description="Paise"),
    in_stock: bool = False,
    featured: bool | None = None,
    sort: Literal["newest", "price_asc", "price_desc", "name"] = "newest",
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=60),
):
    flt: dict = {"is_active": True}
    if q and q.strip():
        rx = {"$regex": escape_regex(q), "$options": "i"}
        flt["$or"] = [{"name": rx}, {"description": rx}, {"tags": rx}]
    if category:
        cat = await Category.find_one(Category.slug == category)
        if cat is None:
            return Page[ProductOut](items=[], **paginate_meta(0, page, page_size))
        flt["category_id"] = cat.id
    price: dict = {}
    if min_price is not None:
        price["$gte"] = min_price
    if max_price is not None:
        price["$lte"] = max_price
    if price:
        flt["price"] = price
    if in_stock:
        flt["stock"] = {"$gt": 0}
    if featured is not None:
        flt["is_featured"] = featured

    query = Product.find(flt)
    total = await query.count()
    items = await query.sort(SORTS[sort]).skip((page - 1) * page_size).limit(page_size).to_list()
    return Page[ProductOut](items=await products_out(items), **paginate_meta(total, page, page_size))


@router.get("/products/hero", response_model=list[ProductOut], summary="The three products pictured on the home page")
async def hero_products():
    """The owner's choice (Store settings). Hidden or deleted picks are skipped; with no valid picks, fall back to featured."""
    chosen = (await get_store_settings()).hero_product_ids or []
    items = []
    for pid in chosen[:3]:
        try:
            p = await Product.get(parse_oid(pid, "Product"))
        except HTTPException:
            continue
        if p and p.is_active:
            items.append(p)
    if not items:
        items = await Product.find({"is_active": True, "is_featured": True}).sort("-created_at").limit(3).to_list()
    return await products_out(items)


@router.get("/products/featured", response_model=list[ProductOut])
async def featured_products(limit: int = Query(8, ge=1, le=24)):
    items = await Product.find({"is_active": True, "is_featured": True}).sort("-created_at").limit(limit).to_list()
    return await products_out(items)


@router.get("/products/recent", response_model=list[ProductOut], summary="Recently added products")
async def recent_products(limit: int = Query(8, ge=1, le=24)):
    items = await Product.find({"is_active": True}).sort("-created_at").limit(limit).to_list()
    return await products_out(items)


@router.get("/products/{slug}", response_model=ProductOut)
async def get_product(slug: str):
    p = await Product.find_one({"slug": slug, "is_active": True})
    if p is None:
        raise HTTPException(404, "Product not found")
    return (await products_out([p]))[0]
