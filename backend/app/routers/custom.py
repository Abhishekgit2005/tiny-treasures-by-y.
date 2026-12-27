from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status

from app.deps import Customer
from app.models import CustomRequest
from app.routers.orders import order_out
from app.schemas.commerce import OrderOut
from app.schemas.common import Page, paginate_meta
from app.schemas.custom import AcceptIn, CustomRequestOut
from app.services import custom as svc
from app.utils import parse_oid

router = APIRouter(prefix="/custom-requests", tags=["Custom orders"])


async def _own(request_id: str, user) -> CustomRequest:
    req = await CustomRequest.get(parse_oid(request_id, "Request"))
    if req is None or req.user_id != user.id:  # same 404 for "missing" and "someone else's"
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return req


@router.post("", response_model=CustomRequestOut, status_code=status.HTTP_201_CREATED,
             summary="Ask for a made-to-order piece (multipart form, up to 4 reference photos)")
async def create_request(
    user: Customer,
    category: Annotated[str, Form(min_length=2, max_length=80)],
    item: Annotated[str, Form(min_length=2, max_length=120)],
    details: Annotated[str, Form(min_length=5, max_length=2000)],
    size: Annotated[str | None, Form(max_length=80)] = None,
    options: Annotated[list[str] | None, Form()] = None,
    budget: Annotated[int | None, Form(ge=0, le=1_000_000_00, description="paise")] = None,
    needed_by: Annotated[str | None, Form(max_length=40)] = None,
    phone: Annotated[str | None, Form(max_length=30)] = None,
    images: Annotated[list[UploadFile] | None, File(description="JPEG/PNG/WebP")] = None,
):
    opts = [o.strip()[:80] for o in (options or []) if o.strip()][:10]
    files = [f for f in (images or []) if f.filename]
    req = await svc.create_request(
        user, category=category.strip(), item=item.strip(), size=(size or "").strip() or None, options=opts,
        details=details.strip(), budget=budget or None, needed_by=(needed_by or "").strip() or None,
        phone=(phone or "").strip() or None, files=files,
    )
    return CustomRequestOut.model_validate(req)


@router.get("", response_model=Page[CustomRequestOut], summary="My custom requests")
async def my_requests(user: Customer, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=50)):
    q = CustomRequest.find(CustomRequest.user_id == user.id)
    total = await q.count()
    rows = await q.sort("-created_at").skip((page - 1) * page_size).limit(page_size).to_list()
    return Page[CustomRequestOut](items=[CustomRequestOut.model_validate(r) for r in rows], **paginate_meta(total, page, page_size))


@router.get("/{request_id}", response_model=CustomRequestOut)
async def get_request(request_id: str, user: Customer):
    return CustomRequestOut.model_validate(await _own(request_id, user))


@router.post("/{request_id}/accept", response_model=OrderOut, status_code=status.HTTP_201_CREATED,
             summary="Accept the owner's quote: creates an order to pay for")
async def accept(request_id: str, data: AcceptIn, user: Customer):
    req = await _own(request_id, user)
    _, order = await svc.accept(user, req, data.address_id, data.note)
    return order_out(order)


@router.post("/{request_id}/decline", response_model=CustomRequestOut)
async def decline(request_id: str, user: Customer):
    return CustomRequestOut.model_validate(await svc.decline(await _own(request_id, user)))


@router.post("/{request_id}/withdraw", response_model=CustomRequestOut)
async def withdraw(request_id: str, user: Customer):
    return CustomRequestOut.model_validate(await svc.withdraw(await _own(request_id, user)))
