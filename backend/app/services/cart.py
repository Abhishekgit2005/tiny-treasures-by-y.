from beanie import PydanticObjectId

from app.models import Cart, Product, User
from app.schemas.commerce import CartLineOut, CartOut
from app.services.store import delivery_charge_for, get_store_settings


async def get_or_create_cart(user: User) -> Cart:
    cart = await Cart.find_one(Cart.user_id == user.id)
    if cart is None:
        cart = Cart(user_id=user.id)
        try:
            await cart.insert()
        except Exception:  # concurrent create; unique index on user_id won
            cart = await Cart.find_one(Cart.user_id == user.id)
    return cart


def unit_price(product: Product, variant_id: str | None) -> tuple[int, str | None]:
    """Server-side price for a product/variant. Returns (paise, variant_name)."""
    if variant_id is None:
        return product.price, None
    for v in product.variants:
        if v.id == variant_id:
            return max(product.price + v.price_adjustment, 0), v.name
    raise KeyError(variant_id)


async def build_cart_out(cart: Cart) -> CartOut:
    products = {
        p.id: p
        for p in await Product.find({"_id": {"$in": [i.product_id for i in cart.items]}}).to_list()
    }
    lines: list[CartLineOut] = []
    subtotal = 0
    qty_by_product: dict[PydanticObjectId, int] = {}
    for it in cart.items:
        qty_by_product[it.product_id] = qty_by_product.get(it.product_id, 0) + it.quantity

    for it in cart.items:
        p = products.get(it.product_id)
        if p is None or not p.is_active:
            lines.append(CartLineOut(
                id=it.id, product_id=it.product_id, slug=None, name=p.name if p else "Unavailable item",
                image_url=p.images[0].url if p and p.images else None, variant_id=it.variant_id,
                variant_name=None, unit_price=0, quantity=it.quantity, line_total=0,
                available_stock=0, issue="No longer available",
            ))
            continue
        try:
            price, vname = unit_price(p, it.variant_id)
            issue = None
        except KeyError:
            price, vname, issue = p.price, None, "This option is no longer available"
        if p.stock <= 0:
            issue = "Out of stock"
        elif qty_by_product[p.id] > p.stock:
            issue = f"Only {p.stock} left"
        line_total = price * it.quantity
        if issue is None:
            subtotal += line_total
        lines.append(CartLineOut(
            id=it.id, product_id=p.id, slug=p.slug, name=p.name,
            image_url=p.images[0].url if p.images else None, variant_id=it.variant_id,
            variant_name=vname, unit_price=price, quantity=it.quantity, line_total=line_total,
            available_stock=p.stock, issue=issue,
        ))

    settings = await get_store_settings()
    delivery = delivery_charge_for(settings, subtotal) if subtotal > 0 else 0
    return CartOut(
        items=lines,
        item_count=sum(l.quantity for l in lines),
        subtotal=subtotal,
        delivery_charge=delivery,
        total=subtotal + delivery,
        free_delivery_threshold=settings.free_delivery_threshold,
        has_issues=any(l.issue for l in lines),
    )
