import jwt
import pytest

from app.config import get_settings
from app.models import Role, User
from app.security import create_access_token
from tests.conftest import ADDRESS, make_client, make_product, register

pytestmark = pytest.mark.asyncio


async def test_admin_is_seeded_once_with_argon2(app):
    admins = await User.find(User.role == Role.admin).to_list()
    assert len(admins) == 1
    assert admins[0].password_hash.startswith("$argon2id$")
    assert "OwnerPass123" not in admins[0].password_hash


async def test_register_hashes_password_and_returns_customer(anon):
    r = await anon.post("/auth/register", json={"name": "Maya", "email": "Maya@Example.com", "password": "Secret123"})
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["role"] == "customer"
    assert body["user"]["email"] == "maya@example.com"  # normalised
    assert "password" not in str(body)
    assert "HttpOnly" in r.headers["set-cookie"]
    u = await User.find_one(User.email == "maya@example.com")
    assert u.password_hash.startswith("$argon2id$")


async def test_cannot_self_register_as_admin(anon):
    r = await anon.post("/auth/register", json={
        "name": "Mallory", "email": "m@example.com", "password": "Secret123", "role": "admin", "is_admin": True,
    })
    assert r.status_code == 201
    assert r.json()["user"]["role"] == "customer"
    assert await User.find(User.role == Role.admin).count() == 1


async def test_duplicate_email_and_weak_password(anon):
    ok = {"name": "Maya", "email": "maya@example.com", "password": "Secret123"}
    assert (await anon.post("/auth/register", json=ok)).status_code == 201
    dup = await anon.post("/auth/register", json={**ok, "email": "MAYA@example.com"})
    assert dup.status_code == 409
    weak = await anon.post("/auth/register", json={**ok, "email": "x@example.com", "password": "short"})
    assert weak.status_code == 422
    assert weak.json()["error"]["status"] == 422
    nonum = await anon.post("/auth/register", json={**ok, "email": "y@example.com", "password": "onlyletters"})
    assert nonum.status_code == 422


async def test_login_logout_revokes_token(app, anon):
    await anon.post("/auth/register", json={"name": "Maya", "email": "maya@example.com", "password": "Secret123"})
    async with make_client(app) as c:
        r = await c.post("/auth/login", json={"email": "maya@example.com", "password": "Secret123"})
        assert r.status_code == 200
        token = r.json()["access_token"]
        assert (await c.get("/auth/me")).status_code == 200
        assert (await c.post("/auth/logout")).status_code == 200
        assert (await c.get("/auth/me")).status_code == 401
        # the old token itself is dead, even if someone copied it
        async with make_client(app) as other:
            assert (await other.get("/auth/me", headers={"Authorization": f"Bearer {token}"})).status_code == 401


async def test_wrong_password_and_unknown_email_are_indistinguishable(anon):
    await anon.post("/auth/register", json={"name": "Maya", "email": "maya@example.com", "password": "Secret123"})
    a = await anon.post("/auth/login", json={"email": "maya@example.com", "password": "Wrong12345"})
    b = await anon.post("/auth/login", json={"email": "nobody@example.com", "password": "Wrong12345"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


async def test_login_is_throttled_after_repeated_failures(anon):
    for _ in range(5):
        assert (await anon.post("/auth/login", json={"email": "z@example.com", "password": "Nope12345"})).status_code == 401
    assert (await anon.post("/auth/login", json={"email": "z@example.com", "password": "Nope12345"})).status_code == 429


async def test_customer_and_admin_doors_are_separate(app, anon):
    # admin credentials don't work on the customer door, and vice versa
    r = await anon.post("/auth/login", json={"email": "owner@tinytreasures-shop.com", "password": "OwnerPass123"})
    assert r.status_code == 401
    await anon.post("/auth/register", json={"name": "Maya", "email": "maya@example.com", "password": "Secret123"})
    r = await anon.post("/auth/admin/login", json={"email": "maya@example.com", "password": "Secret123"})
    assert r.status_code == 401


@pytest.mark.parametrize("method,path", [
    ("GET", "/admin/dashboard"), ("GET", "/admin/products"), ("POST", "/admin/products"),
    ("GET", "/admin/orders"), ("GET", "/admin/customers"), ("PUT", "/admin/settings"),
    ("POST", "/admin/categories"), ("GET", "/admin/inventory"),
])
async def test_admin_routes_reject_anonymous_and_customers(app, customer, anon, method, path):
    assert (await anon.request(method, path, json={})).status_code == 401
    assert (await customer.request(method, path, json={})).status_code == 403


async def test_role_comes_from_database_not_token(app, customer):
    """A forged/self-signed token claiming role=admin for a customer id must not grant access."""
    me = (await customer.get("/auth/me")).json()
    s = get_settings()
    forged = jwt.encode({"sub": me["id"], "role": "admin", "jti": "x1", "type": "access", "exp": 4102444800},
                        s.jwt_secret, algorithm=s.jwt_algorithm)
    async with make_client(app) as c:
        r = await c.get("/admin/dashboard", headers={"Authorization": f"Bearer {forged}"})
        assert r.status_code == 403
    # and a token signed with the wrong key is rejected outright
    bad = jwt.encode({"sub": me["id"], "role": "admin", "jti": "x2", "type": "access", "exp": 4102444800},
                     "wrong-key-wrong-key-wrong-key-wrong-key", algorithm="HS256")
    async with make_client(app) as c:
        assert (await c.get("/admin/dashboard", headers={"Authorization": f"Bearer {bad}"})).status_code == 401


async def test_expired_and_alg_none_tokens_rejected(app, customer):
    me = (await customer.get("/auth/me")).json()
    s = get_settings()
    expired = jwt.encode({"sub": me["id"], "jti": "e1", "type": "access", "exp": 1000}, s.jwt_secret, algorithm="HS256")
    none_alg = jwt.encode({"sub": me["id"], "jti": "n1", "type": "access", "exp": 4102444800}, "", algorithm="none")
    async with make_client(app) as c:
        assert (await c.get("/auth/me", headers={"Authorization": f"Bearer {expired}"})).status_code == 401
        assert (await c.get("/auth/me", headers={"Authorization": f"Bearer {none_alg}"})).status_code == 401


async def test_admin_cannot_use_customer_cart(admin):
    assert (await admin.get("/cart")).status_code == 403


async def test_bootstrap_never_creates_a_second_admin(app, monkeypatch):
    from app.services.bootstrap import ensure_admin
    monkeypatch.setenv("ADMIN_EMAIL", "someone-else@example.com")
    get_settings.cache_clear()
    await ensure_admin()
    await ensure_admin()
    admins = await User.find(User.role == Role.admin).to_list()
    assert [a.email for a in admins] == ["owner@tinytreasures-shop.com"]
    get_settings.cache_clear()


async def test_customer_data_is_isolated(app, customer, admin):
    await customer.post("/account/addresses", json=ADDRESS)
    other = await register(app, email="other@example.com", name="Other Person")
    p = await make_product(admin)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 1})
    addr = (await customer.get("/account/addresses")).json()[0]
    order = (await customer.post("/orders", json={"address_id": addr["id"]})).json()
    assert (await other.get(f"/orders/{order['id']}")).status_code == 404
    assert (await other.post(f"/orders/{order['id']}/cancel")).status_code == 404
    assert (await other.get("/orders")).json()["total"] == 0
    await other.aclose()


async def test_consistent_error_shape_and_bad_ids(anon, admin):
    r = await anon.get("/products/does-not-exist")
    assert r.status_code == 404 and r.json()["error"]["message"] == "Product not found"
    assert (await admin.get("/admin/products/not-an-objectid")).status_code == 404
    r = await anon.get("/products", params={"page": 0})
    assert r.status_code == 422 and "error" in r.json()


async def test_change_password_and_profile(customer, app):
    r = await customer.patch("/account", json={"name": "Asha R", "phone": "9123456789"})
    assert r.status_code == 200 and r.json()["name"] == "Asha R"
    bad = await customer.post("/account/change-password", json={"current_password": "Wrong12345", "new_password": "NewSecret123"})
    assert bad.status_code == 400
    ok = await customer.post("/account/change-password", json={"current_password": "Secret123", "new_password": "NewSecret123"})
    assert ok.status_code == 200
    async with make_client(app) as c:
        assert (await c.post("/auth/login", json={"email": "asha@example.com", "password": "NewSecret123"})).status_code == 200
        assert (await c.post("/auth/login", json={"email": "asha@example.com", "password": "Secret123"})).status_code == 401


# ------------------------------------------------------------ owner changes own sign-in details
OWNER = {"email": "owner@tinytreasures-shop.com", "password": "OwnerPass123"}


async def test_owner_changes_password_and_old_sessions_die(app, admin):
    other_device = make_client(app)  # a second sign-in of the same owner (e.g. the developer)
    assert (await other_device.post("/auth/admin/login", json=OWNER)).status_code == 200

    r = await admin.put("/admin/credentials", json={"current_password": "OwnerPass123", "new_password": "BrandNew456"})
    assert r.status_code == 200, r.text

    # both existing sessions are finished
    assert (await admin.get("/admin/dashboard")).status_code == 401
    assert (await other_device.get("/admin/dashboard")).status_code == 401
    # old password no longer works, new one does
    fresh = make_client(app)
    assert (await fresh.post("/auth/admin/login", json=OWNER)).status_code == 401
    ok = await fresh.post("/auth/admin/login", json={"email": OWNER["email"], "password": "BrandNew456"})
    assert ok.status_code == 200
    assert (await fresh.get("/admin/dashboard")).status_code == 200
    u = await User.find_one(User.email == OWNER["email"])
    assert u.password_hash.startswith("$argon2id$") and "BrandNew456" not in u.password_hash


async def test_owner_changes_email(app, admin):
    r = await admin.put("/admin/credentials", json={"current_password": "OwnerPass123", "new_email": "Boss@Shop.example"})
    assert r.status_code == 200
    c = make_client(app)
    assert (await c.post("/auth/admin/login", json=OWNER)).status_code == 401
    assert (await c.post("/auth/admin/login", json={"email": "boss@shop.example", "password": "OwnerPass123"})).status_code == 200


async def test_credentials_need_correct_current_password(admin):
    r = await admin.put("/admin/credentials", json={"current_password": "wrong-pass1", "new_password": "BrandNew456"})
    assert r.status_code == 400
    assert (await admin.get("/admin/dashboard")).status_code == 200  # nothing changed, still signed in


async def test_credentials_guess_attempts_are_throttled(admin):
    for _ in range(6):
        await admin.put("/admin/credentials", json={"current_password": "wrong-pass1", "new_password": "BrandNew456"})
    r = await admin.put("/admin/credentials", json={"current_password": "OwnerPass123", "new_password": "BrandNew456"})
    assert r.status_code == 429


@pytest.mark.parametrize("body", [
    {"current_password": "OwnerPass123"},                                        # nothing to change
    {"current_password": "OwnerPass123", "new_password": "short1"},              # weak
    {"current_password": "OwnerPass123", "new_password": "onlyletters"},         # no number
    {"current_password": "OwnerPass123", "new_email": "not-an-email"},
])
async def test_credentials_validation(admin, body):
    assert (await admin.put("/admin/credentials", json=body)).status_code == 422


async def test_owner_cannot_take_a_customers_email(app, admin):
    await register(app, email="asha@example.com")
    r = await admin.put("/admin/credentials", json={"current_password": "OwnerPass123", "new_email": "asha@example.com"})
    assert r.status_code == 409


async def test_credentials_are_owner_only(customer, anon):
    body = {"current_password": "Secret123", "new_password": "BrandNew456"}
    assert (await customer.put("/admin/credentials", json=body)).status_code == 403
    assert (await anon.put("/admin/credentials", json=body)).status_code == 401
