from fastapi import APIRouter, HTTPException, status

from app.deps import Customer
from app.models import CartItem, Product
from app.schemas.commerce import CartAddIn, CartOut, CartQuantityIn
from app.services.cart import build_cart_out, get_or_create_cart, unit_price

router = APIRouter(prefix="/cart", tags=["Cart"])

MAX_LINES = 50


@router.get("", response_model=CartOut, summary="Current cart with server-calculated prices")
async def get_cart(user: Customer):
    return await build_cart_out(await get_or_create_cart(user))


@router.post("/items", response_model=CartOut, status_code=status.HTTP_201_CREATED)
async def add_item(data: CartAddIn, user: Customer):
    product = await Product.get(data.product_id)
    if product is None or not product.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    if product.variants and data.variant_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Please choose an option")
    try:
        unit_price(product, data.variant_id)
    except KeyError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That option doesn't exist for this product")

    cart = await get_or_create_cart(user)
    existing = next((i for i in cart.items if i.product_id == product.id and i.variant_id == data.variant_id), None)
    in_cart_other = sum(i.quantity for i in cart.items if i.product_id == product.id and i is not existing)
    new_qty = (existing.quantity if existing else 0) + data.quantity
    if product.stock <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, f"'{product.name}' is out of stock")
    if new_qty + in_cart_other > product.stock:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Only {product.stock} of '{product.name}' available")

    if existing:
        existing.quantity = new_qty
    else:
        if len(cart.items) >= MAX_LINES:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your cart is full")
        cart.items.append(CartItem(product_id=product.id, variant_id=data.variant_id, quantity=data.quantity))
    await cart.save()
    return await build_cart_out(cart)


@router.patch("/items/{item_id}", response_model=CartOut)
async def set_quantity(item_id: str, data: CartQuantityIn, user: Customer):
    cart = await get_or_create_cart(user)
    item = next((i for i in cart.items if i.id == item_id), None)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not in cart")
    product = await Product.get(item.product_id)
    if product is None or not product.is_active:
        raise HTTPException(status.HTTP_409_CONFLICT, "This product is no longer available")
    others = sum(i.quantity for i in cart.items if i.product_id == item.product_id and i.id != item.id)
    if data.quantity + others > product.stock:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Only {product.stock} of '{product.name}' available")
    item.quantity = data.quantity
    await cart.save()
    return await build_cart_out(cart)


@router.delete("/items/{item_id}", response_model=CartOut)
async def remove_item(item_id: str, user: Customer):
    cart = await get_or_create_cart(user)
    before = len(cart.items)
    cart.items = [i for i in cart.items if i.id != item_id]
    if len(cart.items) == before:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not in cart")
    await cart.save()
    return await build_cart_out(cart)


@router.delete("", response_model=CartOut, summary="Empty the cart")
async def clear_cart(user: Customer):
    cart = await get_or_create_cart(user)
    cart.items = []
    await cart.save()
    return await build_cart_out(cart)
