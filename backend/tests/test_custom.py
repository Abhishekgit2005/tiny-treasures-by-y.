"""Custom (made-to-order) requests: request -> quote -> accept -> normal paid order."""
import pytest

from app.models import Order, Product
from tests.conftest import PNG, make_product, register
from tests.test_orders import add_address, stock_of

pytestmark = pytest.mark.asyncio

FORM = {"category": "Customisable Mirrors", "item": "Mirror, 8-10 in", "size": "8-10 in",
        "details": "Name 'Isha' in pink, cherry theme", "budget": "90000", "needed_by": "2027-01-20"}


async def send(customer, files=(), **over):
    data = {**FORM, **over}
    multi = [(k, (None, v)) for k, v in data.items() if not isinstance(v, list)]
    for opt in data.get("options", []):
        multi.append(("options", (None, opt)))
    for name, blob, ctype in files:
        multi.append(("images", (name, blob, ctype)))
    return await customer.post("/custom-requests", files=multi)


async def test_request_validation_and_photos(customer, cloud):
    r = await send(customer, files=[("a.png", PNG, "image/png"), ("b.png", PNG, "image/png")],
                   options=["Name personalisation", "Custom colour combination"])
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["request_number"].startswith("CR-") and q["status"] == "submitted" and q["quote"] is None
    assert q["options"] == ["Name personalisation", "Custom colour combination"]
    assert len(q["reference_images"]) == 2 and q["budget"] == 90000
    assert q["customer_name"] == "Asha Rao" and q["history"][0]["status"] == "submitted"

    assert (await send(customer, details="hi")).status_code == 422  # too short
    assert (await customer.post("/custom-requests", files=[("category", (None, "x"))])).status_code == 422
    too_many = [(f"{i}.png", PNG, "image/png") for i in range(5)]
    assert (await send(customer, files=too_many)).status_code == 400
    assert (await send(customer, files=[("x.gif", b"GIF89a", "image/gif")])).status_code == 415
    assert (await send(customer, files=[("evil.png", b"<?php echo 1;", "image/png")])).status_code == 415
    assert len(cloud["uploaded"]) == 2  # rejected requests uploaded nothing


async def test_login_is_required_and_requests_are_private(app, admin, customer, anon):
    assert (await anon.post("/custom-requests", files=[("category", (None, "x"))])).status_code == 401
    rid = (await send(customer)).json()["id"]
    other = await register(app, email="mira@example.com", name="Mira")
    assert (await other.get(f"/custom-requests/{rid}")).status_code == 404
    assert (await other.post(f"/custom-requests/{rid}/withdraw")).status_code == 404
    assert (await other.get("/custom-requests")).json()["total"] == 0
    assert (await customer.get("/custom-requests")).json()["total"] == 1
    # the owner has a separate admin view; customers cannot use it
    assert (await customer.get("/admin/custom-requests")).status_code == 403
    assert (await admin.get("/admin/custom-requests")).json()["total"] == 1
    assert (await admin.get("/admin/dashboard")).json()["custom_requests_waiting"] == 1
    await other.aclose()


async def test_quote_accept_pay_flow_with_matching_amounts(admin, customer):
    s = (await admin.get("/admin/settings")).json()
    await admin.put("/admin/settings", json={**s, "delivery_charge": 6000})
    stock_item = await make_product(admin, stock=3)
    rid = (await send(customer)).json()["id"]
    addr = await add_address(customer)

    # can't accept before there is a quote
    assert (await customer.post(f"/custom-requests/{rid}/accept", json={"address_id": addr})).status_code == 409
    # input checks for the owner
    assert (await admin.post(f"/admin/custom-requests/{rid}/quote", json={"price": 0})).status_code == 422
    assert (await admin.post(f"/admin/custom-requests/{rid}/quote", json={"price": 99900, "delivery_charge": -1})).status_code == 422

    r = await admin.post(f"/admin/custom-requests/{rid}/quote",
                         json={"price": 84900, "delivery_charge": 8000, "note": "Pearls included", "ready_in_days": 7})
    assert r.status_code == 200 and r.json()["status"] == "quoted"
    quote = (await customer.get(f"/custom-requests/{rid}")).json()["quote"]
    assert (quote["price"], quote["delivery_charge"], quote["total"]) == (84900, 8000, 92900)
    assert quote["ready_in_days"] == 7 and quote["note"] == "Pearls included"

    # owner revises the price; the customer sees the new one
    await admin.post(f"/admin/custom-requests/{rid}/quote", json={"price": 79900, "delivery_charge": 8000})
    assert (await customer.get(f"/custom-requests/{rid}")).json()["quote"]["total"] == 87900

    assert (await customer.post(f"/custom-requests/{rid}/accept", json={"address_id": "nope"})).status_code == 400
    assert (await customer.get(f"/custom-requests/{rid}")).json()["status"] == "quoted"  # a failed accept changes nothing
    r = await customer.post(f"/custom-requests/{rid}/accept", json={"address_id": addr})
    assert r.status_code == 201, r.text
    o = r.json()
    assert (o["subtotal"], o["delivery_charge"], o["total"]) == (79900, 8000, 87900)
    assert o["items"][0]["name"] == "Custom order: Mirror, 8-10 in" and o["items"][0]["product_id"] is None
    assert o["custom_request_id"] == rid and o["payment"]["status"] == "pending" and o["status"] == "pending"
    again = await customer.post(f"/custom-requests/{rid}/accept", json={"address_id": addr})
    assert again.status_code == 409  # a double click never creates two orders
    assert await Order.find({"custom_request_id": __import__("beanie").PydanticObjectId(rid)}).count() == 1
    req = (await customer.get(f"/custom-requests/{rid}")).json()
    assert req["status"] == "accepted" and req["order_id"] == o["id"]
    assert await stock_of(stock_item["id"]) == 3  # made to order: no shelf stock touched

    # the owner sees the very same numbers on the order
    owner = (await admin.get(f"/admin/orders/{o['id']}")).json()
    assert (owner["subtotal"], owner["delivery_charge"], owner["total"]) == (79900, 8000, 87900)
    assert owner["custom_request_id"] == rid

    # normal payment flow
    assert (await customer.post(f"/orders/{o['id']}/payment-reference", json={"reference": "CUSTOM1234567"})).status_code == 200
    paid = (await admin.patch(f"/admin/orders/{o['id']}/payment", json={"status": "paid"})).json()
    assert paid["status"] == "confirmed"
    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["total_sales"] == dash["collected_revenue"] == 87900 and dash["custom_requests_waiting"] == 0

    # cancelling a custom order never touches product stock
    c = await admin.patch(f"/admin/orders/{o['id']}/status", json={"status": "cancelled"})
    assert c.status_code == 200 and c.json()["payment"]["status"] == "refund_pending"
    assert await stock_of(stock_item["id"]) == 3


async def test_decline_reject_withdraw_and_dead_ends(admin, customer):
    a = (await send(customer)).json()["id"]
    b = (await send(customer, item="Tote bag")).json()["id"]
    c = (await send(customer, item="Magnet set")).json()["id"]
    addr = await add_address(customer)

    assert (await customer.post(f"/custom-requests/{a}/decline")).status_code == 409  # nothing to decline yet
    await admin.post(f"/admin/custom-requests/{a}/quote", json={"price": 50000})
    assert (await customer.post(f"/custom-requests/{a}/decline")).json()["status"] == "declined"
    assert (await customer.post(f"/custom-requests/{a}/accept", json={"address_id": addr})).status_code == 409
    assert (await admin.post(f"/admin/custom-requests/{a}/quote", json={"price": 60000})).status_code == 409

    r = await admin.post(f"/admin/custom-requests/{b}/reject", json={"reason": "Too complex for now"})
    assert r.json()["status"] == "rejected" and r.json()["reject_reason"] == "Too complex for now"
    assert (await customer.post(f"/custom-requests/{b}/withdraw")).status_code == 409

    assert (await customer.post(f"/custom-requests/{c}/withdraw")).json()["status"] == "withdrawn"
    assert (await admin.post(f"/admin/custom-requests/{c}/quote", json={"price": 1000})).status_code == 409
    listing = (await admin.get("/admin/custom-requests", params={"status": "declined"})).json()
    assert listing["total"] == 1 and listing["items"][0]["id"] == a
    assert (await admin.get("/admin/custom-requests", params={"q": "tote"})).json()["total"] == 1
    assert (await admin.get("/admin/custom-requests/not-an-id")).status_code == 404


async def test_custom_order_blocked_without_payment_setup(admin, customer):
    rid = (await send(customer)).json()["id"]
    await admin.post(f"/admin/custom-requests/{rid}/quote", json={"price": 50000})
    s = (await admin.get("/admin/settings")).json()
    await admin.put("/admin/settings", json={**s, "upi_id": None})
    addr = await add_address(customer)
    assert (await customer.post(f"/custom-requests/{rid}/accept", json={"address_id": addr})).status_code == 503
    assert (await customer.get(f"/custom-requests/{rid}")).json()["status"] == "quoted"  # still quoted, not stuck
