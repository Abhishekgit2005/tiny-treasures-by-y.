"""Online payment (UPI + owner verification), unpaid-order expiry, and customer/owner number parity."""
from datetime import timedelta

import pytest

from app.models import Order, Product
from app.services.orders import expire_unpaid_orders
from app.utils import utcnow
from tests.conftest import make_product, register
from tests.test_orders import add_address, stock_of

pytestmark = pytest.mark.asyncio


async def place(customer, admin, price=30000, qty=2, stock=5):
    p = await make_product(admin, price=price, stock=stock)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": qty})
    addr = await add_address(customer)
    r = await customer.post("/orders", json={"address_id": addr})
    assert r.status_code == 201, r.text
    return p, r.json()


async def test_checkout_is_closed_until_the_owner_sets_a_upi_id(admin, customer):
    s = (await admin.get("/admin/settings")).json()
    await admin.put("/admin/settings", json={**s, "upi_id": None})
    p = await make_product(admin, stock=3)
    await customer.post("/cart/items", json={"product_id": p["id"]})
    r = await customer.post("/orders", json={"address_id": await add_address(customer)})
    assert r.status_code == 503 and "not set up" in r.json()["error"]["message"]
    assert await stock_of(p["id"]) == 3  # nothing was reserved
    assert (await admin.put("/admin/settings", json={**s, "upi_id": "not a upi id"})).status_code == 422
    assert (await admin.put("/admin/settings", json={**s, "upi_id": "shop@okaxis"})).status_code == 200


async def test_upi_id_is_public_so_customers_know_where_to_pay(admin, anon):
    s = (await anon.get("/settings")).json()
    assert s["upi_id"] == "tinytreasures@okhdfcbank" and s["contact_phone"] == "+91 92033 29997"
    assert s["contact_email"] == "tinytreasuresbyy@gmail.com" and "Nagda" in s["address"]
    assert s["social_links"]["instagram"].endswith("tinytreasures.by.y") and s["social_links"]["whatsapp"] == "919203329997"


async def test_payment_reference_then_owner_verifies(admin, customer, app):
    p, o = await place(customer, admin)
    oid = o["id"]
    ref = lambda v: customer.post(f"/orders/{oid}/payment-reference", json={"reference": v})  # noqa: E731
    assert (await ref("123")).status_code == 422  # too short
    assert (await ref("bad ref!!")).status_code == 400
    r = await ref("  utr123456789012 ")
    assert r.status_code == 200
    assert r.json()["payment"]["status"] == "submitted" and r.json()["payment"]["reference"] == "UTR123456789012"
    assert r.json()["status"] == "pending"  # the customer saying "I paid" never confirms the order
    assert r.json()["can_cancel"] is False
    assert (await customer.post(f"/orders/{oid}/cancel")).status_code == 409  # paid-ish orders go through the store

    # a different customer cannot reuse the same transaction id, nor touch this order
    other = await register(app, email="mira@example.com", name="Mira")
    p2 = await make_product(admin, name="Other", stock=4)
    await other.post("/cart/items", json={"product_id": p2["id"]})
    o2 = (await other.post("/orders", json={"address_id": await add_address(other)})).json()
    assert (await other.post(f"/orders/{o2['id']}/payment-reference", json={"reference": "UTR123456789012"})).status_code == 409
    assert (await other.post(f"/orders/{oid}/payment-reference", json={"reference": "ZZZ999999999"})).status_code == 404
    await other.aclose()

    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["payments_to_verify"] == 1
    assert (await admin.get("/admin/orders", params={"payment_status": "submitted"})).json()["total"] == 1

    # customers cannot mark anything paid themselves
    assert (await customer.patch(f"/admin/orders/{oid}/payment", json={"status": "paid"})).status_code == 403

    r = await admin.patch(f"/admin/orders/{oid}/payment", json={"status": "paid"})
    assert r.json()["payment"]["status"] == "paid" and r.json()["status"] == "confirmed"
    seen = (await customer.get(f"/orders/{oid}")).json()
    assert seen["payment"]["status"] == "paid" and seen["payment"]["paid_at"] and seen["status"] == "confirmed"
    assert (await customer.post(f"/orders/{oid}/payment-reference", json={"reference": "NEWREF123456"})).status_code == 409
    assert (await admin.get("/admin/dashboard")).json()["payments_to_verify"] == 0


async def test_payment_not_found_lets_the_customer_try_again(admin, customer):
    _, o = await place(customer, admin)
    oid = o["id"]
    await customer.post(f"/orders/{oid}/payment-reference", json={"reference": "WRONG1234567"})
    r = await admin.patch(f"/admin/orders/{oid}/payment", json={"status": "failed", "note": "Not found"})
    assert r.json()["payment"]["status"] == "failed" and r.json()["status"] == "pending"
    again = await customer.post(f"/orders/{oid}/payment-reference", json={"reference": "RIGHT1234567"})
    assert again.status_code == 200 and again.json()["payment"]["status"] == "submitted"
    assert (await admin.patch(f"/admin/orders/{oid}/payment", json={"status": "paid"})).json()["status"] == "confirmed"


async def test_cancelling_a_paid_order_leaves_a_refund_to_settle(admin, customer):
    p, o = await place(customer, admin, qty=3, stock=5)
    oid = o["id"]
    await admin.patch(f"/admin/orders/{oid}/payment", json={"status": "paid"})
    assert await stock_of(p["id"]) == 2
    r = await admin.patch(f"/admin/orders/{oid}/status", json={"status": "cancelled", "note": "Could not make it"})
    assert r.json()["status"] == "cancelled" and r.json()["payment"]["status"] == "refund_pending"
    assert await stock_of(p["id"]) == 5
    assert (await admin.patch(f"/admin/orders/{oid}/payment", json={"status": "paid"})).status_code == 409
    assert (await admin.patch(f"/admin/orders/{oid}/payment", json={"status": "refunded"})).json()["payment"]["status"] == "refunded"
    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["total_sales"] == 0 and dash["collected_revenue"] == 0  # cancelled money is not revenue


async def test_unpaid_orders_expire_and_release_stock_but_submitted_ones_are_kept(admin, customer):
    p, unpaid = await place(customer, admin, qty=2, stock=5)
    await customer.post("/cart/items", json={"product_id": p["id"], "quantity": 1})
    waiting = (await customer.post("/orders", json={"address_id": await add_address(customer)})).json()
    await customer.post(f"/orders/{waiting['id']}/payment-reference", json={"reference": "WAITING123456"})
    assert await stock_of(p["id"]) == 2

    assert await expire_unpaid_orders() == 0  # still inside the window
    past = utcnow() - timedelta(hours=1)
    await Order.get_motor_collection().update_many({}, {"$set": {"payment_due_at": past}})
    assert await expire_unpaid_orders() == 1
    assert await expire_unpaid_orders() == 0  # second run changes nothing
    gone = (await customer.get(f"/orders/{unpaid['id']}")).json()
    assert gone["status"] == "cancelled" and gone["payment"]["status"] == "cancelled"
    assert gone["status_history"][-1]["by"] == "system"
    assert (await customer.get(f"/orders/{waiting['id']}")).json()["status"] == "pending"
    assert await stock_of(p["id"]) == 4  # the 2 from the expired order are back


async def test_customer_and_owner_always_see_the_same_amounts(admin, customer):
    """The number the customer sees at every step must equal what the owner sees."""
    s = (await admin.get("/admin/settings")).json()
    await admin.put("/admin/settings", json={**s, "delivery_charge": 6000, "free_delivery_threshold": 200000})
    a = await make_product(admin, name="Frame", price=129900, stock=9,
                           variants=[{"name": "A4", "price_adjustment": 40000}])
    b = await make_product(admin, name="Card", price=17900, stock=9)
    var = (await admin.get(f"/admin/products/{a['id']}")).json()["variants"][0]["id"]
    await customer.post("/cart/items", json={"product_id": a["id"], "variant_id": var, "quantity": 1})
    cart = (await customer.post("/cart/items", json={"product_id": b["id"], "quantity": 3})).json()
    expected_sub = (129900 + 40000) + 3 * 17900
    assert cart["subtotal"] == expected_sub == 223600
    assert cart["delivery_charge"] == 0 and cart["total"] == 223600  # crossed the free-delivery line

    o = (await customer.post("/orders", json={"address_id": await add_address(customer)})).json()
    assert (o["subtotal"], o["delivery_charge"], o["total"]) == (cart["subtotal"], cart["delivery_charge"], cart["total"])
    assert sum(i["line_total"] for i in o["items"]) == o["subtotal"]

    owner = (await admin.get(f"/admin/orders/{o['id']}")).json()
    assert (owner["subtotal"], owner["delivery_charge"], owner["total"]) == (o["subtotal"], o["delivery_charge"], o["total"])
    assert [(i["name"], i["variant_name"], i["unit_price"], i["quantity"], i["line_total"]) for i in owner["items"]] == \
           [(i["name"], i["variant_name"], i["unit_price"], i["quantity"], i["line_total"]) for i in o["items"]]
    row = (await admin.get("/admin/orders")).json()["items"][0]
    assert row["total"] == o["total"] and row["item_count"] == 4
    mine = (await customer.get("/orders")).json()["items"][0]
    assert mine["total"] == o["total"] == row["total"]

    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["total_sales"] == o["total"] and dash["collected_revenue"] == 0 and dash["outstanding_payments"] == o["total"]
    await admin.patch(f"/admin/orders/{o['id']}/payment", json={"status": "paid"})
    dash = (await admin.get("/admin/dashboard")).json()
    assert dash["collected_revenue"] == o["total"] and dash["outstanding_payments"] == 0
    cust = (await admin.get("/admin/customers")).json()["items"][0]
    assert cust["total_spent"] == o["total"] and cust["order_count"] == 1

    # price changes later never rewrite an existing order
    await admin.patch(f"/admin/products/{b['id']}", json={"price": 99900})
    assert (await admin.get(f"/admin/orders/{o['id']}")).json()["total"] == o["total"]
    assert (await customer.get(f"/orders/{o['id']}")).json()["total"] == o["total"]
