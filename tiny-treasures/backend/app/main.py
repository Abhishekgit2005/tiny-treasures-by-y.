import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import DuplicateKeyError, PyMongoError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import get_settings
from app.database import close_db, init_db
from app.routers import account, admin, auth, cart, catalog, custom, orders
from app.services.bootstrap import bootstrap

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("tiny_treasures")

DESCRIPTION = """
REST API for **Tiny Treasures by Y**, a handmade art boutique.

* Amounts are integers in **paise** (₹1 = 100). The frontend only formats them.
* Auth: JWT, sent as an HttpOnly cookie by the website or as `Authorization: Bearer <token>`
  (use the **Authorize** button here after calling `/auth/login` or `/auth/admin/login`).
* Admin routes (`/admin/*`) require the single store-owner account.
* Errors always look like `{"error": {"status": 400, "message": "...", "details": ...}}`.
"""


def error_response(status_code: int, message: str, details=None, headers=None) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"status": status_code, "message": message, "details": details}},
        headers=headers,
    )


async def _sweep_unpaid_orders() -> None:
    """Every 10 minutes: cancel orders nobody paid for in time and put their stock back on the shelf."""
    from app.services.orders import expire_unpaid_orders

    while True:
        try:
            n = await expire_unpaid_orders()
            if n:
                log.info("Cancelled %s unpaid order(s)", n)
        except Exception:
            log.exception("Unpaid-order sweep failed")
        await asyncio.sleep(600)


def create_app(*, manage_db: bool = True) -> FastAPI:
    s = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        sweeper = None
        if manage_db:
            await init_db()
            await bootstrap()
            sweeper = asyncio.create_task(_sweep_unpaid_orders())
        yield
        if sweeper:
            sweeper.cancel()
        if manage_db:
            await close_db()

    app = FastAPI(
        title="Tiny Treasures by Y API",
        version="1.0.0",
        description=DESCRIPTION,
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        if request.url.path.startswith(("/auth", "/account", "/cart", "/orders", "/admin", "/custom-requests")):
            resp.headers.setdefault("Cache-Control", "no-store")
        return resp

    # ------------------------------------------------------- error handlers
    @app.exception_handler(StarletteHTTPException)
    async def http_exc(_: Request, exc: StarletteHTTPException):
        return error_response(exc.status_code, str(exc.detail), headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def validation_exc(_: Request, exc: RequestValidationError):
        details = [
            {"field": ".".join(str(p) for p in e["loc"] if p not in ("body", "query", "path")),
             "message": e["msg"].removeprefix("Value error, ")}
            for e in exc.errors()
        ]
        first = details[0] if details else {"field": "", "message": "Invalid request"}
        msg = f"{first['field']}: {first['message']}" if first["field"] else first["message"]
        return error_response(422, msg, details)

    @app.exception_handler(DuplicateKeyError)
    async def dup_exc(_: Request, exc: DuplicateKeyError):
        return error_response(409, "That record already exists")

    @app.exception_handler(PyMongoError)
    async def mongo_exc(_: Request, exc: PyMongoError):
        log.exception("Database error")
        return error_response(503, "The database is temporarily unavailable. Please try again.")

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception):
        log.exception("Unhandled error")
        return error_response(500, "Something went wrong on our side")

    # --------------------------------------------------------------- routes
    @app.get("/health", tags=["System"])
    async def health():
        return {"status": "ok"}

    for r in (auth.router, account.router, catalog.router, cart.router, orders.router, custom.router, admin.router):
        app.include_router(r)

    return app


app = create_app()
