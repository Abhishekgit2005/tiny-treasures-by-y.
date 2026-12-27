"""Order lifecycle: placement, status transitions, cancellation and stock handling.

Stock safety
------------
Stock is reserved with a single conditional update per product:

    update_one({_id, stock: {$gte: qty}}, {$inc: {stock: -qty}})

MongoDB applies that atomically, so two customers can never both buy the last item and stock can never
go below zero. If any line fails, the lines already reserved are given back before the error is returned.
Cancelling flips the order to `cancelled` with a conditional update on its current status, so exactly one
request can win and stock is restored exactly once.
"""
import logging
import re
import secrets
import string
from datetime import timedelta

from fastapi import HTTPException, status
from pymongo.errors import DuplicateKeyError

from app.models import (
    Cart, CustomRequest, Order, OrderItem, OrderStatus, PaymentStatus, Product, StoreSettings, User,
)
from app.models.commerce import PaymentMethod, StatusEvent
from app.schemas.commerce import OrderCreateIn
from app.services.cart import unit_price
from app.services.payments import get_provider, payments_ready
from app.services.store import delivery_charge_for, get_store_settings
from app.utils import utcnow

log = logging.getLogger("tiny_treasures.orders")

# Allowed transitions (admin). Customers may only use the cancel route below.
TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.pending: {OrderStatus.confirmed, OrderStatus.cancelled},
    OrderStatus.confirmed: {OrderStatus.processing, OrderStatus.cancelled},
    OrderStatus.processing: {OrderStatus.shipped, OrderStatus.cancelled},
    OrderStatus.shipped: {OrderStatus.delivered, OrderStatus.cancelled},
    OrderStatus.delivered: set(),
    OrderStatus.cancelled: set(),
}
# A customer can cancel on their own only while nothing has been paid. After that the store has to be
# contacted (it may already be making the piece) and the owner cancels and refunds.
CUSTOMER_CANCELLABLE = {OrderStatus.pending}
CUSTOMER_CANCEL_PAYMENT = {PaymentStatus.pending, PaymentStatus.failed}
NEEDS_PAYMENT = {OrderStatus.confirmed, OrderStatus.processing, OrderStatus.shipped, OrderStatus.delivered}
UTR_RE = re.compile(r"^[A-Za-z0-9\-]{6,40}$")


def new_order_number() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return f"TT-{utcnow():%y%m%d}-" + "".join(secrets.choice(alphabet) for _ in range(5))


def _event_doc(new_status: OrderStatus, by: str, note: str | None) -> dict:
    ev = StatusEvent(status=new_status, by=by, note=note)
    return {"status": ev.status.value, "at": ev.at, "note": ev.note, "by": ev.by}


async def _release(lines: list[tuple]) -> None:
    col = Product.get_motor_collection()
    for pid, qty in lines:
        if pid is None:  # custom line: nothing was reserved
            continue
        await col.update_one({"_id": pid}, {"$inc": {"stock": qty}})


async def _require_payments() -> "StoreSettings":
    settings = await get_store_settings()
    if not payments_ready(settings):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Online payment is not set up yet, so orders can't be placed right now. Please contact the store.",
        )
    return settings


async def place_order(user: User, data: OrderCreateIn) -> Order:
    await _require_payments()
    cart = await Cart.find_one(Cart.user_id == user.id)
    if cart is None or not cart.items:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your cart is empty")

    address = next((a for a in user.addresses if a.id == data.address_id), None)
    if address is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Please choose a valid delivery address")

    products = {
        p.id: p for p in await Product.find({"_id": {"$in": [i.product_id for i in cart.items]}}).to_list()
    }

    # 1. Price every line on the server from current database values.
    items: list[OrderItem] = []
    for it in cart.items:
        p = products.get(it.product_id)
        if p is None or not p.is_active:
            raise HTTPException(status.HTTP_409_CONFLICT, "An item in your cart is no longer available. Please review your cart.")
        try:
            price, vname = unit_price(p, it.variant_id)
        except KeyError:
            raise HTTPException(status.HTTP_409_CONFLICT, f"The selected option for '{p.name}' is no longer available.")
        items.append(OrderItem(
            product_id=p.id, name=p.name, image_url=p.images[0].url if p.images else None,
            variant_id=it.variant_id, variant_name=vname, unit_price=price,
            quantity=it.quantity, line_total=price * it.quantity,
        ))

    # 2. Reserve stock atomically, line by line, rolling back on failure.
    col = Product.get_motor_collection()
    reserved: list[tuple] = []
    for line in items:
        res = await col.update_one(
            {"_id": line.product_id, "is_active": True, "stock": {"$gte": line.quantity}},
            {"$inc": {"stock": -line.quantity}},
        )
        if res.modified_count != 1:
            await _release(reserved)
            p = products[line.product_id]
            fresh = await Product.get(line.product_id)
            left = fresh.stock if fresh else 0
            msg = f"'{p.name}' is out of stock" if left <= 0 else f"Only {left} of '{p.name}' left in stock"
            raise HTTPException(status.HTTP_409_CONFLICT, msg)
        reserved.append((line.product_id, line.quantity))

    # 3. Create the order (retry on the unlikely order-number collision).
    try:
        settings = await get_store_settings()
        subtotal = sum(i.line_total for i in items)
        delivery = delivery_charge_for(settings, subtotal)
        provider = get_provider(data.payment_method)
        order = None
        for _ in range(5):
            candidate = Order(
                order_number=new_order_number(), user_id=user.id, customer_name=user.name,
                customer_email=user.email, items=items, shipping_address=address,
                subtotal=subtotal, delivery_charge=delivery, total=subtotal + delivery,
                customer_note=(data.note or "").strip() or None,
                status=OrderStatus.pending,
                payment_due_at=utcnow() + timedelta(hours=settings.payment_window_hours),
                status_history=[StatusEvent(status=OrderStatus.pending, by="customer", note="Order placed")],
            )
            candidate.payment = await provider.create_payment(candidate)
            try:
                await candidate.insert()
                order = candidate
                break
            except DuplicateKeyError:
                continue
        if order is None:
            raise RuntimeError("could not allocate an order number")
    except HTTPException:
        await _release(reserved)
        raise
    except Exception:
        await _release(reserved)
        log.exception("Order creation failed; stock released")
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "We couldn't place your order. Please try again.")

    # 4. Empty the cart.
    cart.items = []
    await cart.save()
    return order


async def _transition(order: Order, new: OrderStatus, by: str, note: str | None, extra_set: dict | None = None) -> Order:
    """Atomically move an order from its current status to `new`. Fails with 409 if someone else
    changed it first."""
    col = Order.get_motor_collection()
    set_doc = {"status": new.value, "updated_at": utcnow(), **(extra_set or {})}
    res = await col.update_one(
        {"_id": order.id, "status": order.status.value},
        {"$set": set_doc, "$push": {"status_history": _event_doc(new, by, note)}},
    )
    if res.modified_count != 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order was just updated by someone else. Please refresh and try again.")
    return await Order.get(order.id)


async def cancel_order(order: Order, by: str, reason: str | None) -> Order:
    if order.status == OrderStatus.cancelled:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order is already cancelled")
    allowed = CUSTOMER_CANCELLABLE if by == "customer" else {s for s, t in TRANSITIONS.items() if OrderStatus.cancelled in t}
    if order.status not in allowed or (by == "customer" and order.payment.status not in CUSTOMER_CANCEL_PAYMENT):
        if by == "customer":
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "This order can no longer be cancelled online because payment has been sent. Please contact the store.",
            )
        raise HTTPException(status.HTTP_409_CONFLICT, f"A {order.status.value} order cannot be cancelled")

    extra: dict = {"cancel_reason": (reason or "").strip() or None, "stock_restored": True}
    if order.payment.status in (PaymentStatus.pending, PaymentStatus.failed):
        extra["payment.status"] = PaymentStatus.cancelled.value
    elif order.payment.status in (PaymentStatus.paid, PaymentStatus.submitted):
        extra["payment.status"] = PaymentStatus.refund_pending.value  # money may have arrived: owner settles it
    updated = await _transition(order, OrderStatus.cancelled, by, reason or "Order cancelled", extra)

    # Only the request that won the transition above reaches this line, so stock is restored once.
    await _release([(i.product_id, i.quantity) for i in order.items])
    return updated


async def update_status(order: Order, new: OrderStatus, note: str | None) -> Order:
    if new == OrderStatus.cancelled:
        return await cancel_order(order, "admin", note)
    if new not in TRANSITIONS[order.status]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Cannot move an order from '{order.status.value}' to '{new.value}'",
        )
    if new in NEEDS_PAYMENT and order.payment.status != PaymentStatus.paid:
        raise HTTPException(status.HTTP_409_CONFLICT, "Mark the payment as received before moving this order forward")
    return await _transition(order, new, "admin", note)


PAYMENT_TRANSITIONS: dict[PaymentStatus, set[PaymentStatus]] = {
    PaymentStatus.pending: {PaymentStatus.paid, PaymentStatus.failed},
    PaymentStatus.submitted: {PaymentStatus.paid, PaymentStatus.failed},
    PaymentStatus.failed: {PaymentStatus.paid},
    PaymentStatus.paid: {PaymentStatus.refunded},
    PaymentStatus.refund_pending: {PaymentStatus.refunded, PaymentStatus.cancelled},
    PaymentStatus.refunded: set(),
    PaymentStatus.cancelled: set(),
}


async def set_payment_status(order: Order, new: PaymentStatus, note: str | None) -> Order:
    """Owner records what happened to the money. Marking an unpaid order as paid also confirms it."""
    if new not in PAYMENT_TRANSITIONS[order.payment.status]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Payment is '{order.payment.status.value}' and cannot be changed to '{new.value}'",
        )
    if order.status == OrderStatus.cancelled and new in (PaymentStatus.paid, PaymentStatus.failed):
        raise HTTPException(status.HTTP_409_CONFLICT, "Payment cannot be accepted on a cancelled order")
    now = utcnow()
    set_doc: dict = {"payment.status": new.value, "updated_at": now}
    push: dict = {}
    if new == PaymentStatus.paid:
        set_doc["payment.paid_at"] = now
        if order.status == OrderStatus.pending:
            set_doc["status"] = OrderStatus.confirmed.value
            push["status_history"] = _event_doc(OrderStatus.confirmed, "admin", note or "Payment received")
    update: dict = {"$set": set_doc}
    if push:
        update["$push"] = push
    res = await Order.get_motor_collection().update_one(
        {"_id": order.id, "status": order.status.value, "payment.status": order.payment.status.value}, update,
    )
    if res.matched_count != 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order was just updated. Please refresh and try again.")
    return await Order.get(order.id)


async def submit_payment_reference(order: Order, reference: str) -> Order:
    """Customer says 'I paid' and gives the UPI transaction id. This never marks anything paid."""
    ref = reference.strip().upper()
    if not UTR_RE.match(ref):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter the transaction ID from your UPI app (letters and numbers only, at least 6 characters).")
    if order.status != OrderStatus.pending or order.payment.status not in (
        PaymentStatus.pending, PaymentStatus.failed, PaymentStatus.submitted,
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, "This order is not waiting for payment")
    clash = await Order.find_one({"payment.reference": ref, "_id": {"$ne": order.id}})
    if clash is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This transaction ID was already used for another order. Please check it.")
    now = utcnow()
    res = await Order.get_motor_collection().update_one(
        {"_id": order.id, "status": OrderStatus.pending.value,
         "payment.status": {"$in": [PaymentStatus.pending.value, PaymentStatus.failed.value, PaymentStatus.submitted.value]}},
        {"$set": {"payment.status": PaymentStatus.submitted.value, "payment.reference": ref,
                  "payment.submitted_at": now, "updated_at": now}},
    )
    if res.matched_count != 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order was just updated. Please refresh and try again.")
    return await Order.get(order.id)


async def expire_unpaid_orders() -> int:
    """Cancel orders nobody paid for within the payment window and give their stock back.
    Orders whose payment reference was submitted are left for the owner to decide."""
    rows = await Order.find({
        "status": OrderStatus.pending.value,
        "payment.status": {"$in": [PaymentStatus.pending.value, PaymentStatus.failed.value]},
        "payment_due_at": {"$lt": utcnow()},
    }).to_list()
    n = 0
    for o in rows:
        try:
            await cancel_order(o, "system", "Payment was not received in time")
            n += 1
        except HTTPException:
            continue  # someone else just handled it
    return n


# ------------------------------------------------------- custom request -> order
async def place_custom_order(user: User, req: CustomRequest, address_id: str, note: str | None) -> Order:
    """Turn an accepted quote into a normal order, priced from the quote stored on the server."""
    settings = await _require_payments()
    address = next((a for a in user.addresses if a.id == address_id), None)
    if address is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Please choose a valid delivery address")
    q = req.quote
    label = " / ".join(x for x in [req.size, *req.options] if x) or None
    item = OrderItem(
        product_id=None, name=f"Custom order: {req.item}", image_url=req.reference_images[0].url if req.reference_images else None,
        variant_name=label, unit_price=q.price, quantity=1, line_total=q.price,
    )
    provider = get_provider(PaymentMethod.upi)
    for _ in range(5):
        candidate = Order(
            order_number=new_order_number(), user_id=user.id, customer_name=user.name, customer_email=user.email,
            items=[item], shipping_address=address, subtotal=q.price, delivery_charge=q.delivery_charge,
            total=q.price + q.delivery_charge, customer_note=(note or "").strip() or f"Custom request {req.request_number}",
            status=OrderStatus.pending, custom_request_id=req.id,
            payment_due_at=utcnow() + timedelta(hours=settings.payment_window_hours),
            status_history=[StatusEvent(status=OrderStatus.pending, by="customer", note=f"Quote accepted ({req.request_number})")],
        )
        candidate.payment = await provider.create_payment(candidate)
        try:
            await candidate.insert()
            return candidate
        except DuplicateKeyError:
            continue
    raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "We couldn't place your order. Please try again.")
