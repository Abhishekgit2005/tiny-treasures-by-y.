from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from pymongo.errors import DuplicateKeyError

from app.config import get_settings
from app.deps import CurrentUser, bearer_scheme, extract_token
from app.models import RevokedToken, Role, User
from app.schemas.common import Message
from app.schemas.user import LoginIn, RegisterIn, TokenOut, UserOut
from app.security import (
    create_access_token, decode_access_token, hash_password, login_throttle,
    password_needs_rehash, verify_password,
)
from app.utils import utcnow

router = APIRouter(prefix="/auth", tags=["Authentication"])

BAD_LOGIN = "Incorrect email or password"


def _set_cookie(response: Response, token: str, max_age: int) -> None:
    s = get_settings()
    response.set_cookie(
        s.cookie_name, token, max_age=max_age, httponly=True,
        secure=s.cookie_secure, samesite=s.cookie_samesite, path="/",
    )


def _issue(response: Response, user: User) -> TokenOut:
    token, _, ttl = create_access_token(str(user.id), user.role.value, user.token_epoch)
    _set_cookie(response, token, ttl)
    return TokenOut(access_token=token, expires_in=ttl, user=UserOut.model_validate(user))


async def _login(request: Request, response: Response, data: LoginIn, role: Role) -> TokenOut:
    email = data.email.lower()
    key = f"{request.client.host if request.client else 'unknown'}:{email}"
    if login_throttle.is_blocked(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Please try again in a few minutes.")

    user = await User.find_one(User.email == email)
    # Always run one Argon2 verification so timing doesn't reveal whether the email exists.
    ok = verify_password(data.password, user.password_hash if user else None)
    # Customer and admin sign-in are separate doors: the wrong door gives the same generic error.
    if not (ok and user and user.is_active and user.role == role):
        login_throttle.record_failure(key)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, BAD_LOGIN)

    login_throttle.reset(key)
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
        await user.save()
    return _issue(response, user)


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED, summary="Create a customer account")
async def register(data: RegisterIn, response: Response):
    user = User(
        name=data.name, email=data.email.lower(), phone=data.phone,
        password_hash=hash_password(data.password), role=Role.customer,
    )
    try:
        await user.insert()
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    return _issue(response, user)


@router.post("/login", response_model=TokenOut, summary="Customer sign in")
async def login(data: LoginIn, request: Request, response: Response):
    return await _login(request, response, data, Role.customer)


@router.post("/admin/login", response_model=TokenOut, summary="Store owner sign in")
async def admin_login(data: LoginIn, request: Request, response: Response):
    return await _login(request, response, data, Role.admin)


@router.post("/logout", response_model=Message, summary="Sign out and revoke the current token")
async def logout(
    request: Request, response: Response,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
):
    token = extract_token(request, creds)
    if token:
        try:
            payload = decode_access_token(token)
            from datetime import datetime, timezone
            await RevokedToken(
                jti=payload["jti"], expires_at=datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
            ).insert()
        except DuplicateKeyError:
            pass
        except Exception:
            pass  # expired/invalid tokens need no revocation
    s = get_settings()
    response.delete_cookie(s.cookie_name, path="/", secure=s.cookie_secure, samesite=s.cookie_samesite, httponly=True)
    return Message(message="Signed out")


@router.get("/me", response_model=UserOut, summary="Current user")
async def me(user: CurrentUser):
    return UserOut.model_validate(user)
