import pytest
@pytest.mark.asyncio
@pytest.mark.parametrize("body", [
  {"email": "owner@demo.com", "password": "wrong"},
  {"email": "nobody@x.com", "password": "demo1234"},
  {"email": {"$ne": None}, "password": {"$ne": None}},
  {"email": "' OR 1=1 --", "password": "x"},
  {"email": "admin@x.com", "password": ""},
])
async def test_bad_admin_logins(anon, body):
    r = await anon.post("/auth/admin/login", json=body)
    assert r.status_code in (401, 422, 429), r.text
    assert "access_token" not in r.text
