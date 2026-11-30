import asyncio
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_session_factory
from app.core.mailer import ConsoleMemoryEmailSender, EmailPayload, EmailSender, SmtpEmailSender
from app.core.models import EmailOutbox


async def process_outbox_batch(
    session: AsyncSession,
    *,
    sender: EmailSender,
    batch_size: int = 20,
    now: datetime | None = None,
) -> int:
    current_time = now or datetime.now(UTC)
    stmt = (
        select(EmailOutbox)
        .where(
            EmailOutbox.status == "PENDING",
            EmailOutbox.next_attempt_at <= current_time,
        )
        .order_by(EmailOutbox.created_at.asc())
        .limit(batch_size)
    )
    rows = list((await session.execute(stmt)).scalars().all())
    processed = 0

    for row in rows:
        attempts = row.attempts or 0
        max_attempts = row.max_attempts or 5
        if attempts >= max_attempts:
            continue

        row.attempts = attempts + 1
        try:
            await sender.send(
                EmailPayload(
                    to_email=row.to_email,
                    subject=row.subject,
                    body_text=row.body_text,
                    body_html=row.body_html,
                )
            )
            row.status = "SENT"
            row.sent_at = current_time
            row.last_error = None
            processed += 1
        except Exception as exc:
            row.last_error = str(exc)[:1000]
            if row.attempts >= max_attempts:
                row.status = "FAILED"
            else:
                backoff_seconds = min(300, 10 * (2 ** (row.attempts - 1)))
                row.next_attempt_at = current_time + timedelta(seconds=backoff_seconds)

    await session.flush()
    return processed


async def _run_worker_loop(poll_interval_seconds: float = 5.0) -> None:
    settings = get_settings()
    settings.validate_startup_invariants()
    session_factory = get_session_factory()
    sender: EmailSender
    if settings.app_env == "test":
        sender = ConsoleMemoryEmailSender()
    else:
        sender = SmtpEmailSender(
            host=settings.smtp_host,
            port=settings.smtp_port,
            mail_from=settings.mail_from,
            username=settings.smtp_username,
            password=settings.smtp_password,
            use_tls=settings.smtp_use_tls,
        )

    while True:
        async with session_factory() as session:
            await process_outbox_batch(session, sender=sender)
            await session.commit()
        await asyncio.sleep(poll_interval_seconds)


if __name__ == "__main__":
    asyncio.run(_run_worker_loop())
