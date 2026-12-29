# Tiny Treasures by Y

A full-stack e-commerce site for a handmade art boutique.

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 3, Framer Motion, Lucide React |
| Backend | Python, FastAPI, Beanie ODM (Motor) on MongoDB |
| Auth | JWT (HttpOnly cookie or Bearer), Argon2id password hashing |
| Images | Cloudinary, uploaded through the backend |
| Payments | Online only, by UPI with owner verification; provider abstraction (`app/services/payments.py`) ready for Razorpay |

```
tiny-treasures/
├── backend/            FastAPI app (app/), tests (tests/), .env.example
├── frontend/           React app (src/), brand SVGs in public/brand/
```

## Setup

You need Python 3.11+, Node 20+, a MongoDB database and (for product photos) a Cloudinary account.

### 1. MongoDB
- **Local:** install MongoDB Community and start it, then use `MONGODB_URI=mongodb://localhost:27017`.
- **Atlas (free tier):** create a cluster, add a database user, allow your IP, copy the `mongodb+srv://...` string.

Collections and indexes are created automatically on first start.

### 2. Cloudinary
Create a free account and copy Cloud name, API key and API secret from the dashboard into `backend/.env`.
Secrets stay on the server; the browser never sees them.

### 3. Backend
```bash
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                   # then edit it
python -c "import secrets; print(secrets.token_urlsafe(64))"   # paste into JWT_SECRET
uvicorn app.main:app --reload --port 8000
```
Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` before the first start. The single store-owner account is created
once, at startup, and only if no admin exists. After that you can remove the password from `.env`.

**Handing the shop to its owner.** `ADMIN_EMAIL` / `ADMIN_PASSWORD` are only read once, to create the owner when none exists. The owner then opens **Owner panel > Sign-in details** to choose their own email and password (the current password is required; all older sign-ins end immediately). Afterwards delete `ADMIN_PASSWORD` from `.env`. Passwords are stored hashed (Argon2), so nobody can read them back; if one is forgotten, delete the `role: admin` document in the `users` collection and restart with new `ADMIN_*` values.

- Swagger UI: http://localhost:8000/docs  ·  ReDoc: http://localhost:8000/redoc

### 4. Frontend
```bash
cd frontend
npm install
npm run dev            # http://localhost:5173
```
In development the app calls `/api/...` and Vite forwards it to `localhost:8000`, so the auth cookie is same-origin.

- Shop: http://localhost:5173
- Owner dashboard: http://localhost:5173/admin (sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`)

### First run checklist
1. Sign in at `/admin`. 2. Store settings: contact email, delivery charge, social links.
3. Categories. 4. Products (create, then add photos). 5. Register a customer in another browser and place an order, enter a transaction ID, then mark it paid as the owner.
6. **Set your UPI ID first** (Store settings > Online payment). Until it is saved, checkout returns "Online payment is not set up yet".

## Tests
```bash
cd backend && pytest        # 44 tests: auth, roles, stock, concurrency, orders, uploads, dashboard
cd frontend && npm run build
```
The backend tests run the real app and models over HTTP against an in-memory MongoDB substitute (`mongomock-motor`),
so they need no database. Cloudinary's network calls are replaced in tests.

## API overview (all in Swagger)
| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `/auth/login` (customers), `/auth/admin/login` (owner), `/auth/logout`, `GET /auth/me`, `PUT /admin/credentials` (owner changes own email/password) |
| Account | `GET/PATCH /account`, `POST /account/change-password`, `GET/POST /account/addresses`, `PUT/DELETE /account/addresses/{id}` |
| Storefront | `GET /settings`, `/categories`, `/products` (`q`, `category`, `min_price`, `max_price`, `in_stock`, `featured`, `sort`, `page`), `/products/featured`, `/products/recent`, `/products/{slug}` |
| Cart | `GET /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/{id}`, `DELETE /cart` |
| Orders | `POST /orders`, `GET /orders`, `GET /orders/{id}`, `POST /orders/{id}/cancel` |
| Admin | `/admin/dashboard`, `/admin/products` (+ `/images`, `/stock`), `/admin/categories`, `/admin/inventory`, `/admin/orders` (+ `/status`, `/payment`), `/admin/customers`, `/admin/settings` |

Errors always look like `{"error": {"status": 409, "message": "...", "details": ...}}`.
Money is stored and transferred as **integer paise**; only the UI formats it as rupees.

## How the important rules are enforced
- **One admin.** Public registration can only create customers (there is no role field). The owner is created at startup, `/auth/admin/login` accepts only the admin role, and a partial unique index on `role: admin` makes a second admin impossible at the database level.
- **Roles are never trusted from the client.** Every request loads the user from MongoDB and checks the stored role. The role claim inside the JWT is ignored for authorisation.
- **Prices are never trusted from the client.** Cart and order totals, variant prices and delivery charges are computed on the server.
- **Stock cannot oversell.** Stock is reserved with one atomic conditional update per product (`stock >= qty`). If any line fails, earlier reservations are rolled back. Cancelling uses a status-conditional update so stock is restored exactly once.
- **No cash on delivery.** Customers pay by UPI (QR code or UPI ID), then enter the transaction ID. Payment moves `pending` > `submitted`, and only the owner can mark it `paid` (which confirms the order). Orders cannot move past "confirmed" until paid. Unpaid orders are cancelled after `payment_window_hours` (default 24) and stock returns. Cancelling a paid order marks it `refund_pending` for the owner to settle. For automatic payments, add a Razorpay provider in `app/services/payments.py` (needs your Razorpay keys).
- **Custom orders.** Customer request (with up to 4 photos) > owner quote (price + delivery) > customer accepts > a normal order is created from the stored quote > UPI payment. The price list and catalog PDFs are in `frontend/src/assets/docs` for online viewing and download.
- **Shop data.** `frontend/src/data/shop-catalog.json` holds the price-list products. The preview uses it directly; the real store is filled through the owner dashboard.
- **Uploads.** JPEG/PNG/WebP only, size-limited, and checked by file signature rather than the client's Content-Type. Failed batches leave no orphans; deleting a product or photo deletes the Cloudinary asset.
- **Sessions.** HttpOnly + SameSite cookie, logout revokes the token (stored until it would expire), login attempts are throttled, and login timing doesn't reveal which emails exist.

## Adding Razorpay later
See the docstring in `backend/app/services/payments.py`. Add the method to `PaymentMethod`, implement a provider, and add a verify/webhook route that marks the payment paid. Orders already track `payment.status`, `provider_order_id` and `provider_payment_id` separately from `order.status`.

## Going to production
- **One address.** The `Dockerfile` builds the website and the backend serves it: the site is at `/` and the API at `/api` (Swagger at `/api/docs`). Same address means the sign-in cookie just works, with no CORS settings. Set `FRONTEND_DIST` to a built `frontend/dist` to get the same locally.
- **Render (free).** `render.yaml` describes the service. In Render: New > Blueprint > pick this GitHub repo, then fill in `MONGODB_URI` and the three `CLOUDINARY_*` values (they are asked for once and never stored in GitHub). `JWT_SECRET` is generated for you. Leave `ADMIN_*` empty if the owner already exists in the database. After that, every push to `main` redeploys automatically.
- MongoDB Atlas: under Network Access allow `0.0.0.0/0` (Render's free plan has no fixed address).
- Free Render services sleep after ~15 idle minutes; the first visit afterwards takes about a minute.
- Set `ENVIRONMENT=production`, `COOKIE_SECURE=true`, a real `JWT_SECRET`, and your real `CORS_ORIGINS`. The app refuses to start in production without these.
- The login throttle is in-memory per process. With several workers, add a shared limiter at the proxy.
- Use MongoDB Atlas (or a replica set) with backups. Never commit `backend/.env`.
- Rebranding: replace the images in `frontend/src/assets/brand` and `frontend/public/brand`.
