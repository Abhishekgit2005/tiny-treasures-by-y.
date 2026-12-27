"""Cloudinary integration. Uploads go browser -> this API -> Cloudinary, so the API secret
never reaches the frontend."""
import logging

import cloudinary
import cloudinary.uploader
from fastapi import HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.config import get_settings
from app.models import ProductImage

log = logging.getLogger("tiny_treasures.images")

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _sniff(data: bytes) -> str | None:
    """Identify the real image type from magic bytes (the client-sent Content-Type is not trusted)."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _configure() -> None:
    s = get_settings()
    if not s.cloudinary_configured:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Image uploads are not configured. Set the CLOUDINARY_* variables in backend/.env.",
        )
    cloudinary.config(
        cloud_name=s.cloudinary_cloud_name,
        api_key=s.cloudinary_api_key,
        api_secret=s.cloudinary_api_secret,
        secure=True,
    )


async def read_and_validate(file: UploadFile) -> bytes:
    s = get_settings()
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"'{file.filename}': only JPEG, PNG or WebP images are allowed")
    data = await file.read(s.max_image_bytes + 1)
    if len(data) > s.max_image_bytes:
        raise HTTPException(413, f"'{file.filename}' is larger than {s.max_image_mb} MB")
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"'{file.filename}' is empty")
    if _sniff(data) is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"'{file.filename}' is not a valid JPEG, PNG or WebP image")
    return data


def _upload_sync(data: bytes) -> ProductImage:
    result = cloudinary.uploader.upload(
        data,
        folder=get_settings().cloudinary_folder,
        resource_type="image",
        overwrite=False,
        unique_filename=True,
    )
    return ProductImage(url=result["secure_url"], public_id=result["public_id"])


async def upload_image(data: bytes) -> ProductImage:
    _configure()
    try:
        return await run_in_threadpool(_upload_sync, data)
    except HTTPException:
        raise
    except Exception:
        log.exception("Cloudinary upload failed")
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Image upload failed. Please try again.")


def _destroy_sync(public_id: str) -> None:
    cloudinary.uploader.destroy(public_id, resource_type="image", invalidate=True)


async def delete_images(public_ids: list[str]) -> None:
    """Best effort: a failed remote delete must never block deleting the product itself."""
    if not public_ids or not get_settings().cloudinary_configured:
        return
    _configure()
    for pid in public_ids:
        try:
            await run_in_threadpool(_destroy_sync, pid)
        except Exception:
            log.exception("Could not delete Cloudinary asset %s", pid)
