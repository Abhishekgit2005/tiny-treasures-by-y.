"""Custom (made-to-order) requests.

Flow: customer sends a request (what, size, extras, ideas, reference photos)  ->  owner reviews it and sends a
quote (price + delivery)  ->  customer accepts, which creates a normal order priced from that stored quote  ->
the normal online-payment flow takes over. The price always comes from the owner's quote on the server.
"""
import secrets
import string

from fastapi import HTTPException, UploadFile, status
from pymongo.errors import DuplicateKeyError

from app.config import get_settings
from app.models import CustomEvent, CustomRequest, CustomStatus, Order, Quote, User
from app.models.catalog import ProductImage
from app.services import images as image_service
from app.services import orders as order_service
from app.utils import utcnow

MAX_REFERENCE_IMAGES = 4
MAX_OPEN_REQUESTS = 10
OPEN = {CustomStatus.submitted, CustomStatus.quoted}


def new_request_number() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return f"CR-{utcnow():%y%m%d}-" + "".join(secrets.choice(alphabet) for _ in range(5))


def _event(status_: CustomStatus, by: str, note: str | None = None) -> dict:
    ev = CustomEvent(status=status_, by=by, note=note)
    return {"status": ev.status.value, "at": ev.at, "note": ev.note, "by": ev.by}


async def create_request(user: User, *, category: str, item: str, size: str | None, options: list[str],
                         details: str, budget: int | None, needed_by: str | None, phone: str | None,
                         files: list[UploadFile]) -> CustomRequest:
    if await CustomRequest.find({"user_id": user.id, "status": {"$in": [s.value for s in OPEN]}}).count() >= MAX_OPEN_REQUESTS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "You already have several open requests. Please wait for replies or withdraw one.")
    if len(files) > MAX_REFERENCE_IMAGES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"You can add at most {MAX_REFERENCE_IMAGES} reference photos")
    blobs = [await image_service.read_and_validate(f) for f in files]  # validate everything first
    uploaded: list[ProductImage] = []
    try:
        for b in blobs:
            uploaded.append(await image_service.upload_image(b))
        req = None
        for _ in range(5):
            cand = CustomRequest(
                request_number=new_request_number(), user_id=user.id, customer_name=user.name,
                customer_email=user.email, customer_phone=phone or user.phone, category=category, item=item,
                size=size, options=options, details=details, reference_images=uploaded, budget=budget,
                needed_by=needed_by,
                history=[CustomEvent(status=CustomStatus.submitted, by="customer", note="Request sent")],
            )
            try:
                await cand.insert()
                req = cand
                break
            except DuplicateKeyError:
                continue
        if req is None:
            raise RuntimeError("could not allocate a request number")
        return req
    except HTTPException:
        await image_service.delete_images([u.public_id for u in uploaded])
        raise
    except Exception:
        await image_service.delete_images([u.public_id for u in uploaded])
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "We couldn't send your request. Please try again.")


async def _move(req: CustomRequest, allowed_from: set[CustomStatus], new: CustomStatus, by: str,
                note: str | None, extra: dict | None = None) -> CustomRequest:
    """Atomic status change; fails with 409 if the request changed since it was loaded."""
    if req.status not in allowed_from:
        raise HTTPException(status.HTTP_409_CONFLICT, f"A {req.status.value} request cannot be changed this way")
    res = await CustomRequest.get_motor_collection().update_one(
        {"_id": req.id, "status": req.status.value},
        {"$set": {"status": new.value, "updated_at": utcnow(), **(extra or {})}, "$push": {"history": _event(new, by, note)}},
    )
    if res.modified_count != 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "This request was just updated. Please refresh and try again.")
    return await CustomRequest.get(req.id)


async def send_quote(req: CustomRequest, price: int, delivery_charge: int, note: str | None, ready_in_days: int | None) -> CustomRequest:
    q = Quote(price=price, delivery_charge=delivery_charge, note=(note or "").strip() or None, ready_in_days=ready_in_days)
    return await _move(req, OPEN, CustomStatus.quoted, "admin", "Quote sent", {"quote": q.model_dump()})


async def reject(req: CustomRequest, reason: str | None) -> CustomRequest:
    return await _move(req, OPEN, CustomStatus.rejected, "admin", reason or "The store can't make this one",
                       {"reject_reason": (reason or "").strip() or None})


async def withdraw(req: CustomRequest) -> CustomRequest:
    return await _move(req, OPEN, CustomStatus.withdrawn, "customer", "Request withdrawn")


async def decline(req: CustomRequest) -> CustomRequest:
    return await _move(req, {CustomStatus.quoted}, CustomStatus.declined, "customer", "Quote declined")


async def accept(user: User, req: CustomRequest, address_id: str, note: str | None) -> tuple[CustomRequest, Order]:
    if req.status != CustomStatus.quoted or req.quote is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "There is no quote to accept on this request")
    # Win the race first (so a double click creates one order), then create the order; undo if that fails.
    moved = await _move(req, {CustomStatus.quoted}, CustomStatus.accepted, "customer", "Quote accepted")
    try:
        order = await order_service.place_custom_order(user, moved, address_id, note)
    except Exception:
        await CustomRequest.get_motor_collection().update_one(
            {"_id": req.id, "status": CustomStatus.accepted.value},
            {"$set": {"status": CustomStatus.quoted.value, "updated_at": utcnow()}, "$pop": {"history": 1}},
        )
        raise
    await CustomRequest.get_motor_collection().update_one({"_id": req.id}, {"$set": {"order_id": order.id}})
    return await CustomRequest.get(req.id), order
