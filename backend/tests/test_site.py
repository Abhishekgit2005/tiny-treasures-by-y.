"""One-address deployment: website at /, API at /api, same cookie for both."""
import httpx
import pytest
import pytest_asyncio
from fastapi import FastAPI

import app.main as main
from app.config import get_settings

pytestmark = pytest.mark.asyncio


@pytest.fixture
def site_dir(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html><body>SHOP-SHELL</body></html>")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log('hi')")
    (tmp_path / "favicon.png").write_bytes(b"\x89PNG")
    return tmp_path


@pytest_asyncio.fixture
async def site(app, site_dir, monkeypatch):
    """`app` fixture already initialised the (mock) database; wrap the API the way production does."""
    api = main.create_app(manage_db=False)
    monkeypatch.setattr(get_settings(), "frontend_dist", str(site_dir))
    monkeypatch.setattr(main, "create_app", lambda **kw: api)
    built = main.create_site()
    assert not isinstance(built, FastAPI)  # a plain Starlette wrapper, not the API itself
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=built), base_url="http://test") as c:
        yield c


async def test_pages_fall_back_to_the_shell(site):
    for path in ("/", "/shop", "/admin/login", "/product/pressed-flower-frame", "/admin/orders"):
        r = await site.get(path)
        assert r.status_code == 200 and "SHOP-SHELL" in r.text, path
        assert r.headers["cache-control"] == "no-cache"


async def test_assets_are_served_and_cached(site):
    r = await site.get("/assets/app-abc123.js")
    assert r.status_code == 200 and "console.log" in r.text
    assert "immutable" in r.headers["cache-control"]
    assert (await site.get("/favicon.png")).status_code == 200


async def test_api_lives_under_api_and_not_at_the_root(site):
    assert (await site.get("/api/health")).json() == {"status": "ok"}
    assert (await site.get("/api/products")).status_code == 200
    # browser visits to API-looking page URLs get the website, never a raw API answer
    r = await site.get("/admin/dashboard")
    assert "SHOP-SHELL" in r.text


async def test_owner_sign_in_works_through_api_prefix(site):
    r = await site.post("/api/auth/admin/login", json={"email": "owner@tinytreasures-shop.com", "password": "OwnerPass123"})
    assert r.status_code == 200 and "HttpOnly" in r.headers["set-cookie"]
    assert r.headers["cache-control"] == "no-store"          # private pages are never cached
    assert (await site.get("/api/admin/dashboard")).status_code == 200


async def test_unknown_api_route_is_json_404(site):
    r = await site.get("/api/nope")
    assert r.status_code == 404 and r.json()["error"]["status"] == 404


async def test_without_dist_it_is_just_the_api(app, monkeypatch):
    monkeypatch.setattr(get_settings(), "frontend_dist", None)
    assert isinstance(main.create_site(), FastAPI)
