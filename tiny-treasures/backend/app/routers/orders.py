from fastapi import APIRouter, HTTPException, Query, status

from app.deps import Customer
from app.models import Order
from app.models.commerce import OrderStatus
from app.schemas.common import Page, paginate_meta
from app.schemas.commerce import CancelIn, OrderCreateIn, OrderOut, OrderSummaryOut, PaymentReferenceIn
from app.services import orders as svc
from app.utils import parse_oid

router = APIRouter(prefix="/orders", tags=["Orders"])


def order_out(o: Order) -> OrderOut:
    out = OrderOut.model_validate(o)
    out.can_cancel = o.status in svc.CUSTOMER_CANCELLABLE and o.payment.status in svc.CUSTOMER_CANCEL_PAYMENT
    return out


def summary_out(o: Order) -> OrderSummaryOut:
    return OrderSummaryOut(
        id=o.id, order_number=o.order_number, customer_name=o.customer_name, customer_email=o.customer_email,
        item_count=sum(i.quantity for i in o.items), total=o.total, status=o.status,
        payment_status=o.payment.status, payment_method=o.payment.method, created_at=o.created_at,
    )


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED, summary="Place an order from the cart")
async def create_order(data: OrderCreateIn, user: Customer):
    return order_out(await svc.place_order(user, data))


@router.get("", response_model=Page[OrderSummaryOut], summary="My order history")
async def my_orders(user: Customer, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=50)):
    q = Order.find(Order.user_id == user.id)
    total = await q.count()
    rows = await q.sort("-created_at").skip((page - 1) * page_size).limit(page_size).to_list()
    return Page[OrderSummaryOut](items=[summary_out(o) for o in rows], **paginate_meta(total, page, page_size))


async def _own_order(order_id: str, user) -> Order:
    order = await Order.get(parse_oid(order_id, "Order"))
    # Same 404 whether it doesn't exist or belongs to someone else, so ids can't be probed.
    if order is None or order.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return order


@router.get("/{order_id}", response_model=OrderOut)
async def get_order(order_id: str, user: Customer):
    return order_out(await _own_order(order_id, user))


@router.post("/{order_id}/cancel", response_model=OrderOut, summary="Cancel an order (before it is processed)")
async def cancel(order_id: str, user: Customer, data: CancelIn | None = None):
    order = await _own_order(order_id, user)
    return order_out(await svc.cancel_order(order, "customer", data.reason if data else None))


@router.post("/{order_id}/payment-reference", response_model=OrderOut,
             summary="Send the UPI transaction ID after paying (the owner verifies it)")
async def payment_reference(order_id: str, data: PaymentReferenceIn, user: Customer):
    order = await _own_order(order_id, user)
    return order_out(await svc.submit_payment_reference(order, data.reference))
