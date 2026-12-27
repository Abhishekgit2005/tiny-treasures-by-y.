import os

# Must be set before the app (and its cached settings) is imported.
os.environ.update(
    JWT_SECRET="test-secret-test-secret-test-secret-123456",
    ADMIN_EMAIL="owner@tinytreasures-shop.com",
    ADMIN_PASSWORD="OwnerPass123",
    ADMIN_NAME="Test Owner",
    CLOUDINARY_CLOUD_NAME="demo",
    CLOUDINARY_API_KEY="key",
    CLOUDINARY_API_SECRET="secret",
    MAX_IMAGE_MB="1",
    ENVIRONMENT="development",
)

import httpx
import pytest
import pytest_asyncio
from mongomock_motor import AsyncMongoMockClient

from app.database import init_db
from app.main import create_app
from app.models import ProductImage
from app.security import login_throttle
from app.services import images as image_service
from app.services.bootstrap import bootstrap

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest_asyncio.fixture
async def app():
    login_throttle.clear_all()
    # mongomock does not implement partialFilterExpression and would treat the "single_admin" partial
    # unique index as "one user per role". Real MongoDB honours it; here the rule is covered by app logic tests.
    from app.models import User
    User.Settings.indexes = [i for i in User.Settings.indexes if i.document.get("name") != "single_admin"]
    await init_db(AsyncMongoMockClient(tz_aware=True))
    await bootstrap()
    from app.services.store import get_store_settings
    st = await get_store_settings()
    st.upi_id, st.upi_payee_name = "tinytreasures@okhdfcbank", "Tiny Treasures"
    await st.save()
    return create_app(manage_db=False)


@pytest.fixture
def cloud(monkeypatch):
    """Replace the two network calls to Cloudinary; everything else in the upload path is real."""
    state = {"uploaded": [], "deleted": []}

    def fake_upload(data: bytes):
        n = len(state["uploaded"]) + 1
        img = ProductImage(url=f"https://res.cloudinary.test/img{n}.png", public_id=f"tiny-treasures/products/img{n}")
        state["uploaded"].append(img.public_id)
        return img

    monkeypatch.setattr(image_service, "_upload_sync", fake_upload)
    monkeypatch.setattr(image_service, "_destroy_sync", lambda pid: state["deleted"].append(pid))
    return state


def make_client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest_asyncio.fixture
async def anon(app):
    async with make_client(app) as c:
        yield c


@pytest_asyncio.fixture
async def admin(app):
    async with make_client(app) as c:
        r = await c.post("/auth/admin/login", json={"email": "owner@tinytreasures-shop.com", "password": "OwnerPass123"})
        assert r.status_code == 200, r.text
        yield c


async def register(app, email="asha@example.com", name="Asha Rao", password="Secret123"):
    c = make_client(app)
    r = await c.post("/auth/register", json={"name": name, "email": email, "password": password, "phone": "9876543210"})
    assert r.status_code == 201, r.text
    return c


@pytest_asyncio.fixture
async def customer(app):
    c = await register(app)
    yield c
    await c.aclose()


ADDRESS = {
    "label": "Home", "full_name": "Asha Rao", "phone": "9876543210", "line1": "12 Rose Lane",
    "city": "Pune", "state": "Maharashtra", "postal_code": "411001",
}


async def make_product(admin, name="Pressed Flower Frame", price=129900, stock=5, **kw):
    r = await admin.post("/admin/products", json={"name": name, "price": price, "stock": stock, **kw})
    assert r.status_code == 201, r.text
    return r.json()
