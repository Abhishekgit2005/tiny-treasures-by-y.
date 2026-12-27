from typing import Annotated

import jwt
from beanie import PydanticObjectId
from bson.errors import InvalidId
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import get_settings
from app.models import RevokedToken, Role, User
from app.security import decode_access_token

# auto_error=False so the HttpOnly cookie can be used instead of the Authorization header
bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


def _unauthorized(msg: str = "Not authenticated") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, msg, headers={"WWW-Authenticate": "Bearer"})


def extract_token(request: Request, creds: HTTPAuthorizationCredentials | None) -> str | None:
    if creds and creds.credentials:
        return creds.credentials
    return request.cookies.get(get_settings().cookie_name)


async def get_token_payload(
    request: Request, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)]
) -> dict:
    token = extract_token(request, creds)
    if not token:
        raise _unauthorized()
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Session expired, please sign in again")
    except jwt.PyJWTError:
        raise _unauthorized("Invalid authentication token")
    if await RevokedToken.find_one(RevokedToken.jti == payload["jti"]):
        raise _unauthorized("Session has ended, please sign in again")
    return payload


async def get_current_user(payload: Annotated[dict, Depends(get_token_payload)]) -> User:
    """Loads the user from MongoDB on every request. The role used for authorisation
    comes from the database, never from the token or from anything the client sends."""
    try:
        uid = PydanticObjectId(payload["sub"])
    except (InvalidId, TypeError):
        raise _unauthorized("Invalid authentication token")
    user = await User.get(uid)
    if user is None or not user.is_active:
        raise _unauthorized("Account not found or disabled")
    if payload.get("ver", 0) != user.token_epoch:
        raise _unauthorized("Your sign-in details were changed, please sign in again")
    return user


async def require_customer(user: Annotated[User, Depends(get_current_user)]) -> User:
    if user.role != Role.customer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This area is for customer accounts")
    return user


async def require_admin(user: Annotated[User, Depends(get_current_user)]) -> User:
    if user.role != Role.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access required")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
Customer = Annotated[User, Depends(require_customer)]
Admin = Annotated[User, Depends(require_admin)]
