import hashlib
import json
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.models import IdempotencyKey


def _hash_payload(payload: object) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def execute_idempotent(
    session: AsyncSession,
    *,
    actor_user_id: uuid.UUID,
    scope: str,
    idempotency_key: str,
    request_payload: object,
    operation: Callable[[], Awaitable[tuple[int, dict[str, object]]]],
    ttl_seconds: int = 86400,
    now: datetime | None = None,
) -> tuple[int, dict[str, object]]:
    clean_key = idempotency_key.strip()
    if not clean_key or len(clean_key) > 128:
        raise AppError(
            code="IDEMPOTENCY_KEY_INVALID",
            message="Idempotency-Key header is missing or invalid.",
            status_code=400,
        )

    payload_hash = _hash_payload(request_payload)
    stmt = select(IdempotencyKey).where(
        IdempotencyKey.actor_user_id == actor_user_id,
        IdempotencyKey.scope == scope,
        IdempotencyKey.idempotency_key == clean_key,
    )
    existing = (await session.execute(stmt)).scalar_one_or_none()
    if existing is not None:
        if existing.request_hash != payload_hash:
            raise AppError(
                code="IDEMPOTENCY_CONFLICT",
                message="Idempotency-Key reused with a different request payload.",
                status_code=409,
            )
        return existing.response_status, dict(existing.response_body)

    status_code, body = await operation()
    current_time = now or datetime.now(UTC)
    record = IdempotencyKey(
        actor_user_id=actor_user_id,
        scope=scope,
        idempotency_key=clean_key,
        request_hash=payload_hash,
        response_status=status_code,
        response_body=body,
        expires_at=current_time + timedelta(seconds=ttl_seconds),
    )
    session.add(record)
    await session.flush()
    return status_code, body
