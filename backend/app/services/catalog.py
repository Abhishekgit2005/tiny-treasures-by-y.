from beanie import PydanticObjectId

from app.models import Category, Product
from app.schemas.catalog import CategoryRef, ProductOut


def availability(stock: int, threshold: int) -> str:
    if stock <= 0:
        return "out_of_stock"
    if stock <= threshold:
        return "low_stock"
    return "in_stock"


async def category_map(ids: set[PydanticObjectId] | None = None) -> dict[PydanticObjectId, Category]:
    q = Category.find({"_id": {"$in": list(ids)}}) if ids is not None else Category.find()
    return {c.id: c for c in await q.to_list()}


def product_out(p: Product, cats: dict[PydanticObjectId, Category]) -> ProductOut:
    cat = cats.get(p.category_id) if p.category_id else None
    return ProductOut(
        id=p.id,
        name=p.name,
        slug=p.slug,
        description=p.description,
        price=p.price,
        compare_at_price=p.compare_at_price,
        category=CategoryRef(id=cat.id, name=cat.name, slug=cat.slug) if cat else None,
        images=[{"url": i.url, "public_id": i.public_id} for i in p.images],
        variants=[{"id": v.id, "name": v.name, "price_adjustment": v.price_adjustment} for v in p.variants],
        stock=p.stock,
        low_stock_threshold=p.low_stock_threshold,
        availability=availability(p.stock, p.low_stock_threshold),
        sku=p.sku,
        tags=p.tags,
        is_featured=p.is_featured,
        is_active=p.is_active,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


async def products_out(products: list[Product]) -> list[ProductOut]:
    cats = await category_map({p.category_id for p in products if p.category_id})
    return [product_out(p, cats) for p in products]


async def unique_slug(model, base: str, exclude_id=None) -> str:
    slug, n = base, 2
    while True:
        existing = await model.find_one({"slug": slug})
        if existing is None or (exclude_id is not None and existing.id == exclude_id):
            return slug
        slug = f"{base}-{n}"
        n += 1
