import hmac
import uuid
from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import APIRouter, Depends, Header, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_log
from app.core.config import Settings, get_settings
from app.core.database import get_db_session
from app.core.errors import AppError
from app.modules.identity_auth.models import User, UserSession
from app.modules.identity_auth.rate_limiter import (
    build_login_bucket_keys,
    consume_rate_limit_bucket,
)
from app.modules.identity_auth.security import derive_csrf_token, hash_token, verify_csrf_token
from app.modules.identity_auth.service import (
    authenticate_user,
    logout_session,
    resolve_session_user,
)

router = APIRouter(prefix="/api/auth", tags=["identity-auth"])


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=1024)


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    roles: list[str]
    preferred_locale: str


class CurrentUserResponse(UserProfileResponse):
    csrf_token: str | None = None


class LoginResponse(BaseModel):
    user: UserProfileResponse
    csrf_token: str


class LogoutResponse(BaseModel):
    status: str = "logged_out"


def _extract_client_ip(request: Request) -> str:
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


async def get_current_auth(
    request: Request,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> tuple[User, UserSession]:
    raw_token = request.cookies.get(settings.session_cookie_name)
    return await resolve_session_user(session, settings=settings, raw_token=raw_token)


async def get_current_user(
    auth: tuple[User, UserSession] = Depends(get_current_auth),
) -> User:
    return auth[0]


async def require_csrf(
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
    auth: tuple[User, UserSession] = Depends(get_current_auth),
) -> None:
    _, db_session = auth
    if not x_csrf_token:
        raise AppError(
            code="AUTH_CSRF_INVALID",
            message="Missing CSRF token.",
            status_code=403,
        )
    actual_hash = hash_token(x_csrf_token)
    if not hmac.compare_digest(actual_hash, db_session.csrf_token_hash):
        raise AppError(
            code="AUTH_CSRF_INVALID",
            message="Invalid CSRF token.",
            status_code=403,
        )


def require_roles(*allowed_roles: str) -> Callable[..., Coroutine[Any, Any, User]]:
    allowed = set(allowed_roles)

    async def _guard(user: User = Depends(get_current_user)) -> User:
        user_roles = set(user.roles or [])
        if not allowed.intersection(user_roles):
            raise AppError(
                code="AUTH_FORBIDDEN",
                message="Insufficient permissions for this action.",
                status_code=403,
            )
        return user

    return _guard


@router.post("/login", response_model=LoginResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    client_ip = _extract_client_ip(request)
    email_bucket, ip_bucket = build_login_bucket_keys(email=payload.email, client_ip=client_ip)
    email_allowed = await consume_rate_limit_bucket(session, bucket_key=email_bucket)
    ip_allowed = await consume_rate_limit_bucket(session, bucket_key=ip_bucket)
    if not (email_allowed and ip_allowed):
        raise AppError(
            code="AUTH_RATE_LIMITED",
            message="Too many login attempts. Please try again later.",
            status_code=429,
        )

    result = await authenticate_user(
        session,
        settings=settings,
        email=payload.email,
        password=payload.password,
        client_ip=client_ip,
        user_agent=request.headers.get("user-agent"),
    )

    user = (await session.execute(select(User).where(User.id == result.user_id))).scalar_one()

    await record_audit_log(
        session,
        module="identity_auth",
        entity_type="user",
        entity_id=str(user.id),
        action="USER_LOGIN",
        actor_user_id=user.id,
        after_state={"email": user.email, "client_ip": client_ip},
    )

    response.set_cookie(
        key=settings.session_cookie_name,
        value=result.session_token,
        max_age=settings.session_max_ttl_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )
    return LoginResponse(
        user=UserProfileResponse.model_validate(user),
        csrf_token=result.csrf_token,
    )


@router.post("/logout", response_model=LogoutResponse, dependencies=[Depends(require_csrf)])
async def logout(
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> LogoutResponse:
    raw_token = request.cookies.get(settings.session_cookie_name)
    await logout_session(session, raw_token=raw_token)
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    return LogoutResponse()


@router.get("/me", response_model=CurrentUserResponse)
async def me(
    request: Request,
    auth: tuple[User, UserSession] = Depends(get_current_auth),
    settings: Settings = Depends(get_settings),
) -> CurrentUserResponse:
    user, db_session = auth
    raw_token = request.cookies.get(settings.session_cookie_name)
    csrf_token: str | None = None
    if raw_token:
        candidate = derive_csrf_token(raw_token)
        if verify_csrf_token(candidate, db_session.csrf_token_hash):
            csrf_token = candidate
    return CurrentUserResponse.model_validate(user).model_copy(update={"csrf_token": csrf_token})
