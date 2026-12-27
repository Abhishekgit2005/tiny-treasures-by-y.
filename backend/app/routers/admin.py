"""Store-owner API. Every route in this router requires a valid JWT *and* a database-verified admin role."""
from datetime import timedelta
from typing import Annotated, Literal

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

from app.config import get_settings
from app.deps import Admin, require_admin
from app.models import Category, CustomRequest, CustomStatus, Order, OrderStatus, PaymentStatus, Product, Role, StoreSettings, User, Variant
from app.schemas.catalog import (
    CategoryIn, CategoryOut, CategoryUpdate, ImageReorder, InventoryRow, ProductIn, ProductOut,
    ProductUpdate, StockUpdate,
)
from app.schemas.commerce import (
    AdminPaymentIn, AdminStatusIn, OrderOut, OrderSummaryOut, StoreSettingsIn, StoreSettingsOut,
)
from app.schemas.common import Message, Page, paginate_meta
from app.schemas.custom import CustomRequestOut, QuoteIn, RejectIn
from app.services import custom as custom_service
from app.schemas.user import AddressOut, AdminCredentialsIn
from app.security import hash_password, login_throttle, verify_password
from app.routers.orders import summary_out
from app.services import images as image_service
from app.services import orders as order_service
from app.services.catalog import availability, category_map, products_out, unique_slug
from app.services.store import get_store_settings, settings_out
from app.utils import UTCDatetime, escape_regex, parse_oid, slugify, utcnow

router = APIRouter(prefix="/admin", tags=["Admin"], dependencies=[Depends(require_admin)])


# ============================================================== dashboard
class DailyPoint(BaseModel):
    date: str
    orders: int
    sales: int


class LowStockItem(BaseModel):
    id: PydanticObjectId
    name: str
    stock: int
    low_stock_threshold: int
    image_url: str | None


class DashboardOut(BaseModel):
    total_products: int
    active_products: int
    total_orders: int
    total_customers: int
    pending_orders: int
    in_progress_orders: int
    completed_orders: int
    cancelled_orders: int
    total_sales: int  # value of all non-cancelled orders (paise)
    collected_revenue: int  # of which the owner has confirmed the money arrived
    outstanding_payments: int  # orders not paid yet
    payments_to_verify: int  # customers who sent a transaction ID that the owner has not checked
    custom_requests_waiting: int  # custom requests waiting for a quote
    sales_last_30_days: int
    sales_today: int
    out_of_stock_count: int
    low_stock: list[LowStockItem]
    recent_orders: list[OrderSummaryOut]
    daily: list[DailyPoint]


async def _sum(match: dict) -> int:
    r = await Order.aggregate([{"$match": match}, {"$group": {"_id": None, "t": {"$sum": "$total"}}}]).to_list()
    return r[0]["t"] if r else 0


@router.get("/dashboard", response_model=DashboardOut)
async def dashboard():
    now = utcnow()
    live = {"status": {"$ne": OrderStatus.cancelled.value}}
    start_today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    since30 = start_today - timedelta(days=29)

    total_sales = await _sum(live)
    collected = await _sum({**live, "payment.status": PaymentStatus.paid.value})

    daily_raw = await Order.aggregate([
        {"$match": {**live, "created_at": {"$gte": since30}}},
        {"$group": {
            "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$created_at"}},
            "orders": {"$sum": 1}, "sales": {"$sum": "$total"},
        }},
    ]).to_list()
    by_day = {d["_id"]: d for d in daily_raw}
    daily = []
    for i in range(30):
        day = (since30 + timedelta(days=i)).strftime("%Y-%m-%d")
        d = by_day.get(day)
        daily.append(DailyPoint(date=day, orders=d["orders"] if d else 0, sales=d["sales"] if d else 0))

    low = await Product.find(
        {"is_active": True, "$expr": {"$lte": ["$stock", "$low_stock_threshold"]}}
    ).sort("stock").limit(20).to_list()
    recent = await Order.find().sort("-created_at").limit(6).to_list()

    return DashboardOut(
        total_products=await Product.count(),
        active_products=await Product.find({"is_active": True}).count(),
        total_orders=await Order.count(),
        total_customers=await User.find(User.role == Role.customer).count(),
        pending_orders=await Order.find({"status": OrderStatus.pending.value}).count(),
        in_progress_orders=await Order.find(
            {"status": {"$in": [OrderStatus.confirmed.value, OrderStatus.processing.value, OrderStatus.shipped.value]}}
        ).count(),
        completed_orders=await Order.find({"status": OrderStatus.delivered.value}).count(),
        cancelled_orders=await Order.find({"status": OrderStatus.cancelled.value}).count(),
        total_sales=total_sales,
        collected_revenue=collected,
        outstanding_payments=total_sales - collected,
        payments_to_verify=await Order.find({"payment.status": PaymentStatus.submitted.value, "status": {"$ne": OrderStatus.cancelled.value}}).count(),
        custom_requests_waiting=await CustomRequest.find({"status": CustomStatus.submitted.value}).count(),
        sales_last_30_days=sum(d.sales for d in daily),
        sales_today=daily[-1].sales,
        out_of_stock_count=await Product.find({"is_active": True, "stock": {"$lte": 0}}).count(),
        low_stock=[
            LowStockItem(id=p.id, name=p.name, stock=p.stock, low_stock_threshold=p.low_stock_threshold,
                         image_url=p.images[0].url if p.images else None)
            for p in low
        ],
        recent_orders=[summary_out(o) for o in recent],
        daily=daily,
    )


# ============================================================ categories
async def _cat_out(c: Category) -> CategoryOut:
    n = await Product.find(Product.category_id == c.id).count()
    return CategoryOut(**c.model_dump(), product_count=n)


@router.get("/categories", response_model=list[CategoryOut])
async def admin_categories():
    cats = await Category.find().sort("sort_order", "name").to_list()
    counts = {
        r["_id"]: r["n"]
        for r in await Product.aggregate([{"$group": {"_id": "$category_id", "n": {"$sum": 1}}}]).to_list()
    }
    return [CategoryOut(**c.model_dump(), product_count=counts.get(c.id, 0)) for c in cats]


async def _ensure_unique_category_name(name: str, exclude_id=None) -> None:
    clash = await Category.find_one({"name": {"$regex": f"^{escape_regex(name)}$", "$options": "i"}})
    if clash is not None and clash.id != exclude_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "A category with this name already exists")


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
async def create_category(data: CategoryIn):
    await _ensure_unique_category_name(data.name)
    slug = await unique_slug(Category, slugify(data.name))
    cat = Category(**data.model_dump(), slug=slug)
    try:
        await cat.insert()
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A category with this name already exists")
    return await _cat_out(cat)


@router.patch("/categories/{category_id}", response_model=CategoryOut)
async def update_category(category_id: str, data: CategoryUpdate):
    cat = await Category.get(parse_oid(category_id, "Category"))
    if cat is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found")
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes and changes["name"]:
        changes["name"] = changes["name"].strip()
        await _ensure_unique_category_name(changes["name"], exclude_id=cat.id)
        cat.slug = await unique_slug(Category, slugify(changes["name"]), exclude_id=cat.id)
    for k, v in changes.items():
        setattr(cat, k, v)
    try:
        await cat.save()
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A category with this name already exists")
    return await _cat_out(cat)


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(category_id: str):
    cat = await Category.get(parse_oid(category_id, "Category"))
    if cat is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found")
    n = await Product.find(Product.category_id == cat.id).count()
    if n:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{n} product{'s' if n != 1 else ''} use this category. Move or delete them first.",
        )
    await cat.delete()


# =============================================================== products
async def _get_product(product_id: str) -> Product:
    p = await Product.get(parse_oid(product_id, "Product"))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    return p


async def _check_category(category_id) -> None:
    if category_id is not None and await Category.get(category_id) is None:
        raise HTTPException(422, "Selected category does not exist")


def _build_variants(variants, base_price: int, existing: list[Variant] | None = None) -> list[Variant]:
    known = {v.id for v in (existing or [])}
    out: list[Variant] = []
    for v in variants:
        if base_price + v.price_adjustment <= 0:
            raise HTTPException(422, f"Option '{v.name}' would make the price zero or negative")
        vid = v.id if v.id in known else None
        out.append(Variant(name=v.name.strip(), price_adjustment=v.price_adjustment, **({"id": vid} if vid else {})))
    return out


@router.get("/products", response_model=Page[ProductOut])
async def admin_products(
    q: str | None = Query(None, max_length=80),
    category_id: PydanticObjectId | None = None,
    state: Literal["all", "active", "hidden", "low_stock", "out_of_stock"] = "all",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    flt: dict = {}
    if q and q.strip():
        rx = {"$regex": escape_regex(q), "$options": "i"}
        flt["$or"] = [{"name": rx}, {"sku": rx}, {"tags": rx}]
    if category_id:
        flt["category_id"] = category_id
    if state == "active":
        flt["is_active"] = True
    elif state == "hidden":
        flt["is_active"] = False
    elif state == "out_of_stock":
        flt["stock"] = {"$lte": 0}
    elif state == "low_stock":
        flt["$expr"] = {"$lte": ["$stock", "$low_stock_threshold"]}
    query = Product.find(flt)
    total = await query.count()
    rows = await query.sort("-created_at").skip((page - 1) * page_size).limit(page_size).to_list()
    return Page[ProductOut](items=await products_out(rows), **paginate_meta(total, page, page_size))


@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def create_product(data: ProductIn):
    await _check_category(data.category_id)
    slug = await unique_slug(Product, slugify(data.name))
    fields = data.model_dump(exclude={"variants"})
    p = Product(**fields, slug=slug, variants=_build_variants(data.variants, data.price))
    try:
        await p.insert()
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A product with this name already exists, try again")
    return (await products_out([p]))[0]


@router.get("/products/{product_id}", response_model=ProductOut)
async def admin_get_product(product_id: str):
    return (await products_out([await _get_product(product_id)]))[0]


@router.patch("/products/{product_id}", response_model=ProductOut)
async def update_product(product_id: str, data: ProductUpdate):
    p = await _get_product(product_id)
    ch = data.model_dump(exclude_unset=True, exclude={"variants", "clear_compare_at_price", "clear_category"})
    ch = {k: v for k, v in ch.items() if v is not None}

    if "category_id" in ch:
        await _check_category(ch["category_id"])
    if data.clear_category:
        ch["category_id"] = None
    if data.clear_compare_at_price:
        ch["compare_at_price"] = None
    if "name" in ch:
        ch["name"] = ch["name"].strip()
        if ch["name"] != p.name:
            p.slug = await unique_slug(Product, slugify(ch["name"]), exclude_id=p.id)
    for k, v in ch.items():
        setattr(p, k, v)
    if p.compare_at_price is not None and p.compare_at_price <= p.price:
        raise HTTPException(422, "compare_at_price must be higher than price")
    if data.variants is not None:
        p.variants = _build_variants(data.variants, p.price, p.variants)
    elif "price" in ch:
        _build_variants([type("V", (), {"id": v.id, "name": v.name, "price_adjustment": v.price_adjustment}) for v in p.variants], p.price, p.variants)
    await p.save()
    return (await products_out([p]))[0]


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product(product_id: str):
    p = await _get_product(product_id)
    public_ids = [i.public_id for i in p.images]
    await p.delete()
    await image_service.delete_images(public_ids)  # also remove the files from Cloudinary


@router.patch("/products/{product_id}/stock", response_model=ProductOut, summary="Set or adjust stock atomically")
async def update_stock(product_id: str, data: StockUpdate):
    p = await _get_product(product_id)
    col = Product.get_motor_collection()
    if data.stock is not None:
        await col.update_one({"_id": p.id}, {"$set": {"stock": data.stock, "updated_at": utcnow()}})
    else:
        flt = {"_id": p.id}
        if data.delta < 0:
            flt["stock"] = {"$gte": -data.delta}
        res = await col.update_one(flt, {"$inc": {"stock": data.delta}, "$set": {"updated_at": utcnow()}})
        if res.matched_count != 1:
            raise HTTPException(status.HTTP_409_CONFLICT, "Stock cannot go below zero")
    return (await products_out([await Product.get(p.id)]))[0]


# ---------------------------------------------------------------- images
@router.post("/products/{product_id}/images", response_model=ProductOut, status_code=status.HTTP_201_CREATED,
             summary="Upload one or more product images to Cloudinary")
async def upload_product_images(product_id: str, files: Annotated[list[UploadFile], File(description="JPEG/PNG/WebP")]):
    p = await _get_product(product_id)
    s = get_settings()
    if not files:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No files received")
    if len(p.images) + len(files) > s.max_images_per_product:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"A product can have at most {s.max_images_per_product} images")
    blobs = [await image_service.read_and_validate(f) for f in files]  # validate everything first

    uploaded = []
    try:
        for blob in blobs:
            uploaded.append(await image_service.upload_image(blob))
    except Exception:
        await image_service.delete_images([u.public_id for u in uploaded])  # don't leave orphans behind
        raise
    p.images.extend(uploaded)
    await p.save()
    return (await products_out([p]))[0]


@router.delete("/products/{product_id}/images", response_model=ProductOut, summary="Remove one image")
async def delete_product_image(product_id: str, public_id: str = Query(..., min_length=1)):
    p = await _get_product(product_id)
    if not any(i.public_id == public_id for i in p.images):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found on this product")
    p.images = [i for i in p.images if i.public_id != public_id]
    await p.save()
    await image_service.delete_images([public_id])
    return (await products_out([p]))[0]


@router.put("/products/{product_id}/images/order", response_model=ProductOut, summary="Reorder images (first = cover)")
async def reorder_images(product_id: str, data: ImageReorder):
    p = await _get_product(product_id)
    by_id = {i.public_id: i for i in p.images}
    if set(data.public_ids) != set(by_id) or len(data.public_ids) != len(by_id):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The list must contain every current image exactly once")
    p.images = [by_id[x] for x in data.public_ids]
    await p.save()
    return (await products_out([p]))[0]


# ============================================================== inventory
@router.get("/inventory", response_model=Page[InventoryRow])
async def inventory(
    q: str | None = Query(None, max_length=80),
    low_only: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=1, le=100),
):
    flt: dict = {}
    if q and q.strip():
        rx = {"$regex": escape_regex(q), "$options": "i"}
        flt["$or"] = [{"name": rx}, {"sku": rx}]
    if low_only:
        flt["$expr"] = {"$lte": ["$stock", "$low_stock_threshold"]}
    query = Product.find(flt)
    total = await query.count()
    rows = await query.sort("stock", "name").skip((page - 1) * page_size).limit(page_size).to_list()
    cats = await category_map()
    items = [
        InventoryRow(
            id=p.id, name=p.name, sku=p.sku, image_url=p.images[0].url if p.images else None,
            category_name=cats[p.category_id].name if p.category_id in cats else None,
            stock=p.stock, low_stock_threshold=p.low_stock_threshold,
            availability=availability(p.stock, p.low_stock_threshold), is_active=p.is_active,
        )
        for p in rows
    ]
    return Page[InventoryRow](items=items, **paginate_meta(total, page, page_size))


# ================================================================= orders
@router.get("/orders", response_model=Page[OrderSummaryOut])
async def admin_orders(
    status_: OrderStatus | None = Query(None, alias="status"),
    payment_status: PaymentStatus | None = None,
    q: str | None = Query(None, max_length=80, description="Order number, name or email"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    flt: dict = {}
    if status_:
        flt["status"] = status_.value
    if payment_status:
        flt["payment.status"] = payment_status.value
    if q and q.strip():
        rx = {"$regex": escape_regex(q), "$options": "i"}
        flt["$or"] = [{"order_number": rx}, {"customer_name": rx}, {"customer_email": rx}]
    query = Order.find(flt)
    total = await query.count()
    rows = await query.sort("-created_at").skip((page - 1) * page_size).limit(page_size).to_list()
    return Page[OrderSummaryOut](items=[summary_out(o) for o in rows], **paginate_meta(total, page, page_size))


async def _get_order(order_id: str) -> Order:
    o = await Order.get(parse_oid(order_id, "Order"))
    if o is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return o


def _admin_order_out(o: Order) -> OrderOut:
    out = OrderOut.model_validate(o)
    out.can_cancel = OrderStatus.cancelled in order_service.TRANSITIONS[o.status]
    return out


@router.get("/orders/{order_id}", response_model=OrderOut)
async def admin_order(order_id: str):
    return _admin_order_out(await _get_order(order_id))


@router.patch("/orders/{order_id}/status", response_model=OrderOut, summary="Move an order through its lifecycle")
async def admin_update_status(order_id: str, data: AdminStatusIn):
    return _admin_order_out(await order_service.update_status(await _get_order(order_id), data.status, data.note))


@router.patch("/orders/{order_id}/payment", response_model=OrderOut, summary="Record payment: received, not found, or refunded")
async def admin_update_payment(order_id: str, data: AdminPaymentIn):
    return _admin_order_out(await order_service.set_payment_status(await _get_order(order_id), data.status, data.note))


# ====================================================== custom requests
async def _get_request(request_id: str) -> CustomRequest:
    r = await CustomRequest.get(parse_oid(request_id, "Request"))
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return r


@router.get("/custom-requests", response_model=Page[CustomRequestOut])
async def admin_custom_requests(
    status_: CustomStatus | None = Query(None, alias="status"),
    q: str | None = Query(None, max_length=80, description="Request number, name, email or item"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    flt: dict = {}
    if status_:
        flt["status"] = status_.value
    if q and q.strip():
        rx = {"$regex": escape_regex(q), "$options": "i"}
        flt["$or"] = [{"request_number": rx}, {"customer_name": rx}, {"customer_email": rx}, {"item": rx}]
    query = CustomRequest.find(flt)
    total = await query.count()
    rows = await query.sort("-created_at").skip((page - 1) * page_size).limit(page_size).to_list()
    return Page[CustomRequestOut](items=[CustomRequestOut.model_validate(r) for r in rows], **paginate_meta(total, page, page_size))


@router.get("/custom-requests/{request_id}", response_model=CustomRequestOut)
async def admin_custom_request(request_id: str):
    return CustomRequestOut.model_validate(await _get_request(request_id))


@router.post("/custom-requests/{request_id}/quote", response_model=CustomRequestOut, summary="Send (or change) a price quote")
async def admin_quote(request_id: str, data: QuoteIn):
    r = await _get_request(request_id)
    return CustomRequestOut.model_validate(
        await custom_service.send_quote(r, data.price, data.delivery_charge, data.note, data.ready_in_days))


@router.post("/custom-requests/{request_id}/reject", response_model=CustomRequestOut, summary="Say the store can't make this one")
async def admin_reject_request(request_id: str, data: RejectIn | None = None):
    r = await _get_request(request_id)
    return CustomRequestOut.model_validate(await custom_service.reject(r, data.reason if data else None))


# ============================================================== customers
class CustomerRow(BaseModel):
    id: PydanticObjectId
    name: str
    email: str
    phone: str | None
    order_count: int
    total_spent: int
    last_order_at: UTCDatetime | None
    created_at: UTCDatetime


class CustomerDetail(CustomerRow):
    addresses: list[AddressOut]
    orders: list[OrderSummaryOut]


async def _order_stats(ids: list) -> dict:
    rows = await Order.aggregate([
        {"$match": {"user_id": {"$in": ids}, "status": {"$ne": OrderStatus.cancelled.value}}},
        {"$group": {"_id": "$user_id", "n": {"$sum": 1}, "spent": {"$sum": "$total"}, "last": {"$max": "$created_at"}}},
    ]).to_list()
    return {r["_id"]: r for r in rows}


def _customer_row(u: User, stats: dict) -> dict:
    s = stats.get(u.id)
    last = s["last"] if s else None
    if last is not None and last.tzinfo is None:
        from datetime import timezone
        last = last.replace(tzinfo=timezone.utc)
    return dict(
        id=u.id, name=u.name, email=u.email, phone=u.phone,
        order_count=s["n"] if s else 0, total_spent=s["spent"] if s else 0,
        last_order_at=last, created_at=u.created_at,
    )


@router.get("/customers", response_model=Page[CustomerRow])
async def customers(
    q: str | None = Query(None, max_length=80),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    flt: dict = {"role": Role.customer.value}
    if q and q.strip():
        rx = {"$regex": escape_regex(q), "$options": "i"}
        flt["$or"] = [{"name": rx}, {"email": rx}, {"phone": rx}]
    query = User.find(flt)
    total = await query.count()
    users = await query.sort("-created_at").skip((page - 1) * page_size).limit(page_size).to_list()
    stats = await _order_stats([u.id for u in users])
    return Page[CustomerRow](items=[CustomerRow(**_customer_row(u, stats)) for u in users], **paginate_meta(total, page, page_size))


@router.get("/customers/{customer_id}", response_model=CustomerDetail)
async def customer_detail(customer_id: str):
    u = await User.get(parse_oid(customer_id, "Customer"))
    if u is None or u.role != Role.customer:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Customer not found")
    stats = await _order_stats([u.id])
    orders = await Order.find(Order.user_id == u.id).sort("-created_at").limit(50).to_list()
    return CustomerDetail(
        **_customer_row(u, stats),
        addresses=[AddressOut.model_validate(a) for a in u.addresses],
        orders=[summary_out(o) for o in orders],
    )


# ============================================================== settings
@router.get("/settings", response_model=StoreSettingsOut)
async def admin_get_settings():
    return settings_out(await get_store_settings())


@router.put("/settings", response_model=StoreSettingsOut)
async def admin_update_settings(data: StoreSettingsIn):
    doc = await get_store_settings()
    for k, v in data.model_dump().items():
        setattr(doc, k, v)
    await doc.save()
    return settings_out(doc)


# ============================================================== owner sign-in details
@router.put("/credentials", response_model=Message, summary="Change the owner's sign-in email and/or password")
async def change_credentials(data: AdminCredentialsIn, request: Request, response: Response, admin: Admin):
    """Needs the current password even though the owner is signed in (a left-open screen can't take over the shop).
    On success every existing sign-in of this account, including the current one, stops working."""
    key = f"owner-credentials:{admin.id}"
    if login_throttle.is_blocked(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Please try again in a few minutes.")
    if not verify_password(data.current_password, admin.password_hash):
        login_throttle.record_failure(key)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    login_throttle.reset(key)

    if data.new_email:
        email = data.new_email.lower()
        if email != admin.email:
            if await User.find_one(User.email == email):
                raise HTTPException(status.HTTP_409_CONFLICT, "That email is already used by another account")
            admin.email = email
    if data.new_password:
        admin.password_hash = hash_password(data.new_password)
    admin.token_epoch += 1
    try:
        await admin.save()
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "That email is already used by another account")
    response.delete_cookie(get_settings().cookie_name, path="/")
    return Message(message="Sign-in details updated. Please sign in again.")
