import pytest

from tests.conftest import PNG, make_product

pytestmark = pytest.mark.asyncio


async def test_category_and_product_crud(admin, anon):
    c = (await admin.post("/admin/categories", json={"name": "Greeting Cards", "sort_order": 1})).json()
    assert c["slug"] == "greeting-cards"
    assert (await admin.post("/admin/categories", json={"name": "greeting cards"})).status_code == 409

    p = await make_product(admin, name="Wildflower Card", price=24900, stock=10, category_id=c["id"],
                           variants=[{"name": "A6", "price_adjustment": 0}, {"name": "A5", "price_adjustment": 5000}],
                           tags=["Card", " FLORAL "], is_featured=True, description="Hand pressed")
    assert p["slug"] == "wildflower-card" and p["availability"] == "in_stock"
    assert p["tags"] == ["card", "floral"] and p["category"]["slug"] == "greeting-cards"
    assert len(p["variants"]) == 2 and all(v["id"] for v in p["variants"])

    # duplicate names get distinct slugs
    p2 = await make_product(admin, name="Wildflower Card")
    assert p2["slug"] == "wildflower-card-2"

    # edit: change price keeping variant ids
    v_ids = [v["id"] for v in p["variants"]]
    r = await admin.patch(f"/admin/products/{p['id']}", json={
        "price": 29900, "variants": [{"id": v_ids[0], "name": "A6", "price_adjustment": 0}, {"name": "A4", "price_adjustment": 9000}]})
    assert r.status_code == 200, r.text
    new = r.json()
    assert new["price"] == 29900 and new["variants"][0]["id"] == v_ids[0] and new["variants"][1]["id"] != v_ids[1]

    # public catalogue
    pub = (await anon.get(f"/products/{p['slug']}")).json()
    assert pub["name"] == "Wildflower Card"
    assert [x["slug"] for x in (await anon.get("/products/featured")).json()] == ["wildflower-card"]
    cats = (await anon.get("/categories")).json()
    assert cats[0]["product_count"] == 1

    # category with products can't be deleted
    assert (await admin.delete(f"/admin/categories/{c['id']}")).status_code == 409
    assert (await admin.delete(f"/admin/products/{p['id']}")).status_code == 204
    assert (await anon.get(f"/products/{p['slug']}")).status_code == 404
    await admin.delete(f"/admin/products/{p2['id']}")
    assert (await admin.delete(f"/admin/categories/{c['id']}")).status_code == 204


async def test_product_validation(admin):
    bad = [
        {"name": "x", "price": 100},
        {"name": "Ok name", "price": 0},
        {"name": "Ok name", "price": -5},
        {"name": "Ok name", "price": 1000, "stock": -1},
        {"name": "Ok name", "price": 1000, "compare_at_price": 500},
        {"name": "Ok name", "price": 1000, "category_id": "64b7f0f0f0f0f0f0f0f0f0f0"},
        {"name": "Ok name", "price": 1000, "variants": [{"name": "Big", "price_adjustment": -1000}]},
    ]
    for body in bad:
        r = await admin.post("/admin/products", json=body)
        assert r.status_code == 422, (body, r.text)


async def test_search_filter_sort_and_hidden_products(admin, anon):
    cat = (await admin.post("/admin/categories", json={"name": "Bookmarks"})).json()
    await make_product(admin, name="Rose Bookmark", price=9900, stock=3, category_id=cat["id"], tags=["rose"])
    await make_product(admin, name="Lotus Painting", price=250000, stock=0, description="Watercolour lotus")
    await make_product(admin, name="Hidden Draft", price=5000, is_active=False)
    await make_product(admin, name="Butterfly Frame", price=45000, stock=2)

    names = lambda r: [x["name"] for x in r.json()["items"]]  # noqa: E731
    r = await anon.get("/products")
    assert r.json()["total"] == 3 and "Hidden Draft" not in names(r)
    assert names(await anon.get("/products", params={"q": "lotus"})) == ["Lotus Painting"]
    assert names(await anon.get("/products", params={"q": "ROSE"})) == ["Rose Bookmark"]
    assert names(await anon.get("/products", params={"q": ".*"})) == []  # regex is escaped, not executed
    assert names(await anon.get("/products", params={"category": "bookmarks"})) == ["Rose Bookmark"]
    assert names(await anon.get("/products", params={"in_stock": True, "sort": "price_asc"})) == ["Rose Bookmark", "Butterfly Frame"]
    assert names(await anon.get("/products", params={"sort": "price_desc"}))[0] == "Lotus Painting"
    assert names(await anon.get("/products", params={"min_price": 40000, "max_price": 100000})) == ["Butterfly Frame"]
    r = await anon.get("/products", params={"page_size": 2, "page": 2})
    assert r.json()["pages"] == 2 and len(r.json()["items"]) == 1
    # availability flags
    by = {x["name"]: x["availability"] for x in (await anon.get("/products")).json()["items"]}
    assert by == {"Rose Bookmark": "low_stock", "Lotus Painting": "out_of_stock", "Butterfly Frame": "low_stock"}
    # admin still sees the hidden product
    assert (await admin.get("/admin/products", params={"state": "hidden"})).json()["total"] == 1
    assert [x["name"] for x in (await anon.get("/products/recent")).json()][0] == "Butterfly Frame"


async def test_stock_updates_never_go_negative(admin):
    p = await make_product(admin, stock=4)
    assert (await admin.patch(f"/admin/products/{p['id']}/stock", json={"delta": -3})).json()["stock"] == 1
    assert (await admin.patch(f"/admin/products/{p['id']}/stock", json={"delta": -2})).status_code == 409
    assert (await admin.patch(f"/admin/products/{p['id']}/stock", json={"stock": 20})).json()["stock"] == 20
    assert (await admin.patch(f"/admin/products/{p['id']}/stock", json={"stock": 1, "delta": 1})).status_code == 422
    low = (await admin.get("/admin/inventory", params={"low_only": True})).json()
    assert low["total"] == 0


async def test_image_upload_validation_reorder_and_cleanup(admin, cloud):
    p = await make_product(admin)
    pid = p["id"]
    files = lambda *items: [("files", it) for it in items]  # noqa: E731

    ok = await admin.post(f"/admin/products/{pid}/images", files=files(
        ("a.png", PNG, "image/png"), ("b.png", PNG, "image/png")))
    assert ok.status_code == 201, ok.text
    imgs = ok.json()["images"]
    assert [i["public_id"] for i in imgs] == ["tiny-treasures/products/img1", "tiny-treasures/products/img2"]

    # wrong content-type, disguised file (type header lies), oversize, empty
    assert (await admin.post(f"/admin/products/{pid}/images", files=files(("x.gif", b"GIF89a", "image/gif")))).status_code == 415
    assert (await admin.post(f"/admin/products/{pid}/images", files=files(("evil.png", b"<?php echo 1;", "image/png")))).status_code == 415
    assert (await admin.post(f"/admin/products/{pid}/images", files=files(("big.png", PNG + b"0" * 1_100_000, "image/png")))).status_code == 413
    assert (await admin.post(f"/admin/products/{pid}/images", files=files(("e.png", b"", "image/png")))).status_code == 400
    # a bad file in a batch uploads nothing
    before = len(cloud["uploaded"])
    r = await admin.post(f"/admin/products/{pid}/images", files=files(("a.png", PNG, "image/png"), ("x.gif", b"GIF89a", "image/gif")))
    assert r.status_code == 415 and len(cloud["uploaded"]) == before

    # reorder -> first is cover
    order = [imgs[1]["public_id"], imgs[0]["public_id"]]
    r = await admin.put(f"/admin/products/{pid}/images/order", json={"public_ids": order})
    assert [i["public_id"] for i in r.json()["images"]] == order
    assert (await admin.put(f"/admin/products/{pid}/images/order", json={"public_ids": order[:1]})).status_code == 400

    # replace = delete + upload; deleting removes the remote asset
    r = await admin.delete(f"/admin/products/{pid}/images", params={"public_id": order[0]})
    assert r.status_code == 200 and len(r.json()["images"]) == 1 and order[0] in cloud["deleted"]
    assert (await admin.delete(f"/admin/products/{pid}/images", params={"public_id": "nope"})).status_code == 404

    # deleting the product removes its remaining images from Cloudinary
    assert (await admin.delete(f"/admin/products/{pid}")).status_code == 204
    assert order[1] in cloud["deleted"]


async def test_image_limit_and_unconfigured_cloudinary(admin, cloud, monkeypatch):
    p = await make_product(admin)
    many = [("files", (f"{i}.png", PNG, "image/png")) for i in range(9)]
    assert (await admin.post(f"/admin/products/{p['id']}/images", files=many)).status_code == 400

    from app.config import get_settings
    s = get_settings()
    monkeypatch.setattr(s, "cloudinary_api_secret", None)
    r = await admin.post(f"/admin/products/{p['id']}/images", files=[("files", ("a.png", PNG, "image/png"))])
    assert r.status_code == 503 and "CLOUDINARY" in r.json()["error"]["message"]


async def test_settings_roundtrip_affects_public_site(admin, anon):
    pub = (await anon.get("/settings")).json()
    assert pub["business_name"] == "Tiny Treasures by Y"
    body = {**pub, "contact_email": "hello@tinytreasures-shop.com", "delivery_charge": 6000,
            "free_delivery_threshold": 100000, "social_links": {"instagram": "https://instagram.com/tinytreasuresbyy"}}
    assert (await admin.put("/admin/settings", json=body)).status_code == 200
    again = (await anon.get("/settings")).json()
    assert again["delivery_charge"] == 6000 and again["social_links"]["instagram"].endswith("tinytreasuresbyy")
    assert (await admin.put("/admin/settings", json={**body, "delivery_charge": -1})).status_code == 422


async def test_owner_chooses_home_page_pictures(admin, anon):
    a = await make_product(admin, name="Pic A", price=10000, stock=5)
    b = await make_product(admin, name="Pic B", price=10000, stock=5, is_featured=True)
    c = await make_product(admin, name="Pic C", price=10000, stock=5)
    # nothing chosen: falls back to featured
    assert [p["name"] for p in (await anon.get("/products/hero")).json()] == ["Pic B"]
    st = (await admin.get("/admin/settings")).json()
    st["hero_product_ids"] = [c["id"], a["id"], "not-an-id"]
    assert (await admin.put("/admin/settings", json=st)).status_code == 200
    assert [p["name"] for p in (await anon.get("/products/hero")).json()] == ["Pic C", "Pic A"]
    # a hidden pick is skipped
    await admin.patch(f"/admin/products/{c['id']}", json={"is_active": False})
    assert [p["name"] for p in (await anon.get("/products/hero")).json()] == ["Pic A"]
    # at most three
    st["hero_product_ids"] = [a["id"], b["id"], c["id"], a["id"]]
    assert (await admin.put("/admin/settings", json=st)).status_code == 422
    # customers cannot change it
    assert (await anon.put("/admin/settings", json=st)).status_code in (401, 403)
