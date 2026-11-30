import hashlib
from datetime import UTC, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


def build_login_bucket_keys(*, email: str, client_ip: str) -> tuple[str, str]:
    normalized_email = email.strip().lower()
    normalized_ip = client_ip.strip() or "unknown"
    email_digest = hashlib.sha256(normalized_email.encode("utf-8")).hexdigest()
    return (
        f"login:email:{email_digest}",
        f"login:ip:{normalized_ip}",
    )


async def consume_rate_limit_bucket(
    session: AsyncSession,
    *,
    bucket_key: str,
    window_seconds: int = 900,
    max_attempts: int = 10,
    now: datetime | None = None,
) -> bool:
    """Atomically increment bucket within window. Returns True if allowed, False if exceeded."""
    current_time = now or datetime.now(UTC)
    window_cutoff = current_time - timedelta(seconds=window_seconds)

    stmt = text(
        """
        INSERT INTO auth_rate_limits (bucket_key, window_start, attempt_count, updated_at)
        VALUES (:bucket_key, :now, 1, :now)
        ON CONFLICT (bucket_key) DO UPDATE
        SET
            window_start = CASE
                WHEN auth_rate_limits.window_start <= :cutoff THEN EXCLUDED.window_start
                ELSE auth_rate_limits.window_start
            END,
            attempt_count = CASE
                WHEN auth_rate_limits.window_start <= :cutoff THEN 1
                ELSE auth_rate_limits.attempt_count + 1
            END,
            updated_at = EXCLUDED.updated_at
        RETURNING attempt_count
        """
    )
    result = await session.execute(
        stmt,
        {
            "bucket_key": bucket_key,
            "now": current_time,
            "cutoff": window_cutoff,
        },
    )
    count_val: int = result.scalar_one()
    return count_val <= max_attempts
