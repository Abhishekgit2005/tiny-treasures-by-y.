import asyncio

import pytest

from app.models import Product
from tests.conftest import ADDRESS, make_product, register

pytestmark = pytest.mark.asyncio


async def add_address(c, **over):
    r = await c.post("/account/addresses", json={**ADDRESS, **over})
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def stock_of(pid) -> int:
    return (await Product.get(pid)).stock


async def test_address_management(customer):
    a1 = await add_address(customer)
    a2 = await add_address(customer, label="Work", is_default=True, line1="3 Studio Road")
    addrs = (await customer.get("/account/addresses")).json()
    assert [a["is_default"] for a in addrs] == [False, True]
    r = await customer.put(f"/account/addresses/{a1}", json={**ADDRESS, "city": "Mumbai", "is_default": True})
    assert r.json()["city"] == "Mumbai"
    assert [a["is_default"] for a in (await customer.get("/account/addresses")).json()] == [True, False]
    assert (await customer.delete(f"/account/addresses/{a1}")).status_code == 204
    assert (await customer.get("/account/addresses")).json()[0]["is_default"] is True  # default re-assigned
    assert (await customer.delete(f"/account/addresses/{a1}")).status_code == 404
    assert (await customer.post("/account/addresses", json={**ADDRESS, "phone": "abc"})).status_code == 422


async def test_cart_prices_come_from_server_and_respect_stock(admin, customer):
    p = await make_product(admin, price=10000, stock=3, variants=[{"name": "Large", "price_adjustment": 2500}])
    vid = p["variants"][0]["id"]

    assert (await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 1})).status_code == 400  # must pick option
    assert (await customer.post("/cart/items", json={"product_id": p["id"], "variant_id": "bogus"})).status_code == 400
    r = await customer.post("/cart/items", json={"product_id": p["id"], "variant_id": vid, "quantity": 2})
    assert r.status_code == 201
    cart = r.json()
    assert cart["subtotal"] == 25000 and cart["items"][0]["unit_price"] == 12500
    # a client-sent price is ignored entirely
    r = await customer.post("/cart/items", json={"product_id": p["id"], "variant_id": vid, "quantity": 1, "price": 1, "unit_price": 1})
    assert r.json()["subtotal"] == 37500 and len(r.json()["items"]) == 1  # merged into one line

    assert (await customer.post("/cart/items", json={"product_id": p["id"], "variant_id": vid, "quantity": 1})).status_code == 409  # 4 > 3 stock
    item = cart["items"][0]["id"]
    assert (await customer.patch(f"/cart/items/{item}", json={"quantity": 9})).status_code == 409
    assert (await customer.patch(f"/cart/items/{item}", json={"quantity": 1})).json()["subtotal"] == 12500
    assert (await customer.patch(f"/cart/items/{item}", json={"quantity": 0})).status_code == 422
    assert (await customer.delete(f"/cart/items/{item}")).json()["items"] == []
    assert (await customer.delete(f"/cart/items/{item}")).status_code == 404


async def test_cart_persists_in_database_across_sessions(app, admin, customer):
    p = await make_product(admin)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 2})
    from tests.conftest import make_client
    async with make_client(app) as again:
        await again.post("/auth/login", json={"email": "asha@example.com", "password": "Secret123"})
        assert (await again.get("/cart")).json()["item_count"] == 2


async def test_delivery_charge_and_free_threshold(admin, customer):
    s = (await admin.get("/admin/settings")).json()
    await admin.put("/admin/settings", json={**s, "delivery_charge": 6000, "free_delivery_threshold": 50000})
    p = await make_product(admin, price=20000, stock=10)
    c1 = (await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 1})).json()
    assert (c1["subtotal"], c1["delivery_charge"], c1["total"]) == (20000, 6000, 26000)
    c3 = (await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 2})).json()
    assert (c3["subtotal"], c3["delivery_charge"], c3["total"]) == (60000, 0, 60000)


async def test_place_order_reduces_stock_and_waits_for_payment(admin, customer):
    s = (await admin.get("/admin/settings")).json()
    await admin.put("/admin/settings", json={**s, "delivery_charge": 5000})
    p = await make_product(admin, price=30000, stock=5)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 2})
    addr = await add_address(customer)

    r = await customer.post("/orders", json={"address_id": addr, "payment_method": "upi", "note": "Gift wrap please"})
    assert r.status_code == 201, r.text
    o = r.json()
    assert o["order_number"].startswith("TT-") and o["status"] == "pending"
    assert (o["subtotal"], o["delivery_charge"], o["total"]) == (60000, 5000, 65000)
    assert o["payment"] == {"method": "upi", "status": "pending", "reference": None, "submitted_at": None, "paid_at": None}
    assert o["payment_due_at"]  # unpaid orders are released after the payment window
    assert o["shipping_address"]["city"] == "Pune" and o["items"][0]["unit_price"] == 30000
    assert o["can_cancel"] is True and o["status_history"][0]["status"] == "pending"
    assert await stock_of(p["id"]) == 3
    assert (await customer.get("/cart")).json()["items"] == []  # cart emptied

    # later price changes don't rewrite history; order keeps its snapshot
    await admin.patch(f"/admin/products/{p['id']}", json={"price": 99900, "name": "Renamed"})
    again = (await customer.get(f"/orders/{o['id']}")).json()
    assert again["items"][0]["unit_price"] == 30000 and again["items"][0]["name"] == "Pressed Flower Frame"
    hist = (await customer.get("/orders")).json()
    assert hist["total"] == 1 and hist["items"][0]["item_count"] == 2


async def test_order_validation(admin, customer):
    addr = await add_address(customer)
    assert (await customer.post("/orders", json={"address_id": addr})).status_code == 400  # empty cart
    p = await make_product(admin)
    await customer.post("/cart/items", json={"product_id": p["id"]})
    assert (await customer.post("/orders", json={"address_id": "nope"})).status_code == 400
    assert (await customer.post("/orders", json={"address_id": addr, "payment_method": "card"})).status_code == 422
    assert (await customer.post("/orders", json={"address_id": addr, "payment_method": "cod"})).status_code == 422  # cash on delivery is gone
    assert (await customer.post("/orders", json={"address_id": addr, "payment_method": "razorpay"})).status_code == 422
    assert await stock_of(p["id"]) == 5  # nothing reserved by failed attempts


async def test_cannot_order_more_than_stock_and_rolls_back_partial_reservations(admin, customer):
    a = await make_product(admin, name="Plenty", stock=10)
    b = await make_product(admin, name="Scarce", stock=2)
    addr = await add_address(customer)
    await customer.post("/cart/items", json={"product_id": a["id"], "quantity": 3})
    await customer.post("/cart/items", json={"product_id": b["id"], "quantity": 2})
    # stock drops after the item was added to the cart
    await admin.patch(f"/admin/products/{b['id']}/stock", json={"stock": 1})
    cart = (await customer.get("/cart")).json()
    assert cart["has_issues"] and any(i["issue"] == "Only 1 left" for i in cart["items"])

    r = await customer.post("/orders", json={"address_id": addr})
    assert r.status_code == 409 and "Only 1" in r.json()["error"]["message"]
    assert await stock_of(a["id"]) == 10 and await stock_of(b["id"]) == 1  # 'Plenty' reservation was rolled back


async def test_hidden_or_deleted_product_blocks_checkout(admin, customer):
    p = await make_product(admin)
    addr = await add_address(customer)
    await customer.post("/cart/items", json={"product_id": p["id"]})
    await admin.patch(f"/admin/products/{p['id']}", json={"is_active": False})
    assert (await customer.post("/orders", json={"address_id": addr})).status_code == 409
    await admin.delete(f"/admin/products/{p['id']}")
    cart = (await customer.get("/cart")).json()
    assert cart["items"][0]["issue"] == "No longer available" and cart["subtotal"] == 0
    assert (await customer.post("/orders", json={"address_id": addr})).status_code == 409


async def test_two_customers_racing_for_the_last_item(app, admin):
    p = await make_product(admin, name="Last One", stock=1)
    buyers = []
    for i in range(6):
        c = await register(app, email=f"buyer{i}@example.com", name=f"Buyer {i}")
        addr = await add_address(c)
        await c.post("/cart/items", json={"product_id": p["id"]})
        buyers.append((c, addr))

    results = await asyncio.gather(*[c.post("/orders", json={"address_id": a}) for c, a in buyers])
    codes = sorted(r.status_code for r in results)
    assert codes == [201, 409, 409, 409, 409, 409], codes
    assert await stock_of(p["id"]) == 0  # never negative
    for c, _ in buyers:
        await c.aclose()


async def test_cancel_restores_stock_exactly_once(admin, customer):
    p = await make_product(admin, stock=5)
    addr = await add_address(customer)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 3})
    o = (await customer.post("/orders", json={"address_id": addr})).json()
    assert await stock_of(p["id"]) == 2

    # two simultaneous cancels: exactly one wins
    r1, r2 = await asyncio.gather(
        customer.post(f"/orders/{o['id']}/cancel", json={"reason": "Changed my mind"}),
        customer.post(f"/orders/{o['id']}/cancel", json={"reason": "Changed my mind"}),
    )
    assert sorted([r1.status_code, r2.status_code]) == [200, 409]
    assert await stock_of(p["id"]) == 5  # restored once, not twice
    done = (await customer.get(f"/orders/{o['id']}")).json()
    assert done["status"] == "cancelled" and done["payment"]["status"] == "cancelled" and done["cancel_reason"] == "Changed my mind"
    assert done["status_history"][-1]["by"] == "customer" and done["can_cancel"] is False
    assert (await customer.post(f"/orders/{o['id']}/cancel")).status_code == 409


async def test_admin_lifecycle_needs_payment_first(admin, customer):
    p = await make_product(admin, stock=5, price=40000)
    addr = await add_address(customer)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 2})
    o = (await customer.post("/orders", json={"address_id": addr})).json()
    oid = o["id"]
    st = lambda s, note=None: admin.patch(f"/admin/orders/{oid}/status", json={"status": s, "note": note})  # noqa: E731
    pay = lambda s: admin.patch(f"/admin/orders/{oid}/payment", json={"status": s})  # noqa: E731

    # nothing can move forward until the money is confirmed
    for step in ("confirmed", "processing", "shipped", "delivered"):
        assert (await st(step)).status_code == 409
    r = await pay("paid")  # marking it paid also confirms the order
    assert r.status_code == 200 and r.json()["payment"]["status"] == "paid" and r.json()["payment"]["paid_at"]
    assert r.json()["status"] == "confirmed"
    assert (await pay("paid")).status_code == 409  # can't pay twice
    assert (await st("shipped")).status_code == 409  # can't skip steps
    assert (await st("processing")).json()["status"] == "processing"
    # paid orders can't be cancelled by the customer online
    assert (await customer.post(f"/orders/{oid}/cancel")).status_code == 409
    assert (await st("shipped", "Courier: BlueDart 123")).json()["status_history"][-1]["note"] == "Courier: BlueDart 123"
    r = await st("delivered")
    assert r.json()["status"] == "delivered" and r.json()["payment"]["status"] == "paid"
    assert (await st("cancelled")).status_code == 409 and (await st("pending")).status_code == 409

    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["completed_orders"] == 1 and dash["collected_revenue"] == 80000 and dash["outstanding_payments"] == 0
    assert [x["status"] for x in (await customer.get(f"/orders/{oid}")).json()["status_history"]] == \
        ["pending", "confirmed", "processing", "shipped", "delivered"]


async def test_admin_cancel_restores_stock_and_blocks_payment_edits(admin, customer):
    p = await make_product(admin, stock=4)
    addr = await add_address(customer)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 4})
    o = (await customer.post("/orders", json={"address_id": addr})).json()
    assert await stock_of(p["id"]) == 0
    r = await admin.patch(f"/admin/orders/{o['id']}/status", json={"status": "cancelled", "note": "Item damaged"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert await stock_of(p["id"]) == 4
    assert (await admin.patch(f"/admin/orders/{o['id']}/payment", json={"status": "paid"})).status_code == 409
    assert (await customer.get(f"/orders/{o['id']}")).json()["payment"]["status"] == "cancelled"  # nothing was paid
    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["cancelled_orders"] == 1 and dash["total_sales"] == 0


async def test_admin_order_list_filters_and_customers(app, admin, customer):
    p = await make_product(admin, stock=9, price=15000)
    addr = await add_address(customer)
    for _ in range(2):
        await customer.post("/cart/items", json={"product_id": p["id"]})
        await customer.post("/orders", json={"address_id": addr})
    all_ = (await admin.get("/admin/orders")).json()
    assert all_["total"] == 2
    first = all_["items"][0]
    await admin.patch(f"/admin/orders/{first['id']}/payment", json={"status": "paid"})  # paying confirms
    assert (await admin.get("/admin/orders", params={"status": "confirmed"})).json()["total"] == 1
    assert (await admin.get("/admin/orders", params={"status": "pending"})).json()["total"] == 1
    assert (await admin.get("/admin/orders", params={"q": first["order_number"][-5:]})).json()["total"] == 1
    assert (await admin.get("/admin/orders", params={"q": "asha@example"})).json()["total"] == 2
    assert (await admin.get("/admin/orders", params={"payment_status": "paid"})).json()["total"] == 1
    assert (await admin.get("/admin/orders", params={"payment_status": "pending"})).json()["total"] == 1

    cust = (await admin.get("/admin/customers")).json()
    assert cust["total"] == 1 and cust["items"][0]["order_count"] == 2 and cust["items"][0]["total_spent"] == 30000
    detail = (await admin.get(f"/admin/customers/{cust['items'][0]['id']}")).json()
    assert len(detail["orders"]) == 2 and detail["addresses"][0]["city"] == "Pune"
    assert "password" not in str(detail)
    admin_id = (await admin.get("/auth/me")).json()["id"]
    assert (await admin.get(f"/admin/customers/{admin_id}")).status_code == 404  # owner isn't listed as a customer


async def test_dashboard_numbers_and_low_stock(admin, customer):
    await make_product(admin, name="Plenty", stock=50)
    await make_product(admin, name="Nearly Gone", stock=2, low_stock_threshold=5)
    await make_product(admin, name="Sold Out", stock=0)
    p = await make_product(admin, name="Bought", stock=10, price=20000)
    addr = await add_address(customer)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 3})
    await customer.post("/orders", json={"address_id": addr})

    d = (await admin.get("/admin/dashboard")).json()
    assert d["total_products"] == 4 and d["total_orders"] == 1 and d["total_customers"] == 1
    assert d["pending_orders"] == 1 and d["total_sales"] == 60000 and d["sales_today"] == 60000
    assert d["sales_last_30_days"] == 60000 and len(d["daily"]) == 30 and d["daily"][-1]["orders"] == 1
    assert sorted(x["name"] for x in d["low_stock"]) == ["Nearly Gone", "Sold Out"]
    assert d["out_of_stock_count"] == 1 and d["recent_orders"][0]["customer_name"] == "Asha Rao"
