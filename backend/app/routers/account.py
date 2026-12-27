from fastapi import APIRouter, HTTPException, status

from app.deps import Customer
from app.schemas.common import Message
from app.schemas.user import AddressIn, AddressOut, PasswordChange, ProfileUpdate, UserOut
from app.models import Address
from app.security import hash_password, verify_password

router = APIRouter(prefix="/account", tags=["Customer account"])

MAX_ADDRESSES = 10


@router.get("", response_model=UserOut)
async def get_profile(user: Customer):
    return UserOut.model_validate(user)


@router.patch("", response_model=UserOut, summary="Update name / phone")
async def update_profile(data: ProfileUpdate, user: Customer):
    if data.name is not None:
        user.name = data.name.strip()
    if "phone" in data.model_fields_set:
        user.phone = data.phone
    await user.save()
    return UserOut.model_validate(user)


@router.post("/change-password", response_model=Message)
async def change_password(data: PasswordChange, user: Customer):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    user.password_hash = hash_password(data.new_password)
    await user.save()
    return Message(message="Password updated")


# -------------------------------------------------------------- addresses
def _normalise_default(user, preferred_id: str | None) -> None:
    """Exactly one default when any address exists."""
    if not user.addresses:
        return
    chosen = preferred_id or next((a.id for a in user.addresses if a.is_default), user.addresses[0].id)
    for a in user.addresses:
        a.is_default = a.id == chosen


@router.get("/addresses", response_model=list[AddressOut])
async def list_addresses(user: Customer):
    return [AddressOut.model_validate(a) for a in user.addresses]


@router.post("/addresses", response_model=AddressOut, status_code=status.HTTP_201_CREATED)
async def add_address(data: AddressIn, user: Customer):
    if len(user.addresses) >= MAX_ADDRESSES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"You can save up to {MAX_ADDRESSES} addresses")
    addr = Address(**data.model_dump())
    first = not user.addresses
    user.addresses.append(addr)
    _normalise_default(user, addr.id if (data.is_default or first) else None)
    await user.save()
    return AddressOut.model_validate(addr)


@router.put("/addresses/{address_id}", response_model=AddressOut)
async def update_address(address_id: str, data: AddressIn, user: Customer):
    idx = next((i for i, a in enumerate(user.addresses) if a.id == address_id), None)
    if idx is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Address not found")
    updated = Address(id=address_id, **data.model_dump())
    user.addresses[idx] = updated
    _normalise_default(user, address_id if data.is_default else None)
    await user.save()
    return AddressOut.model_validate(user.addresses[idx])


@router.delete("/addresses/{address_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_address(address_id: str, user: Customer):
    before = len(user.addresses)
    user.addresses = [a for a in user.addresses if a.id != address_id]
    if len(user.addresses) == before:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Address not found")
    _normalise_default(user, None)  # past orders keep their own address snapshot
    await user.save()
