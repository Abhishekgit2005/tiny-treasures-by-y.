"""Startup tasks: create the single store-owner account (once) and the default store settings."""
import logging

from pymongo.errors import DuplicateKeyError

from app.config import get_settings
from app.models import Role, User
from app.security import hash_password, validate_password_strength
from app.services.store import get_store_settings

log = logging.getLogger("tiny_treasures.bootstrap")


async def ensure_admin() -> None:
    s = get_settings()
    if await User.find_one(User.role == Role.admin):
        return  # an owner already exists; env values are never used to overwrite it
    if not (s.admin_email and s.admin_password):
        log.warning("No admin account exists and ADMIN_EMAIL / ADMIN_PASSWORD are not set. "
                    "Set them in backend/.env and restart to create the store owner.")
        return
    try:
        validate_password_strength(s.admin_password)
    except ValueError as e:
        log.error("ADMIN_PASSWORD rejected: %s", e)
        return
    email = s.admin_email.strip().lower()
    if await User.find_one(User.email == email):
        log.error("Cannot create admin: a customer account already uses %s. Use a different ADMIN_EMAIL.", email)
        return
    try:
        await User(name=s.admin_name, email=email, password_hash=hash_password(s.admin_password), role=Role.admin).insert()
        log.info("Store owner account created for %s", email)
    except DuplicateKeyError:
        pass  # another worker created it first (the single_admin unique index guarantees only one)


async def bootstrap() -> None:
    await ensure_admin()
    await get_store_settings()
