import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.core.models
import app.modules.capability_catalog.models
import app.modules.identity_auth.models
import app.modules.scope_analysis.models  # noqa: F401
from app.core.database import Base
from app.core.errors import AppError
from app.core.mailer import EmailPayload
from app.core.models import EmailOutbox
from app.modules.approval_workflow.service import decide_approval_request
from app.modules.document_ingestion.service import (
    validate_and_stage_upload,
)
from app.modules.document_ingestion.storage import InMemoryObjectStore
from app.modules.quoting_workbench.service import calculate_quote_summary
from app.worker import process_outbox_batch


class _FailingSender:
    async def send(self, message: EmailPayload) -> None:
        _ = message
        raise RuntimeError("SMTP connection refused")


async def test_quote_and_approval_invalid_input_guards() -> None:
    with pytest.raises(AppError) as cost_exc:
        calculate_quote_summary(base_cost_total=Decimal("-1.00"))
    assert cost_exc.value.code == "QUOTE_INVALID_COST"

    with pytest.raises(AppError) as margin_exc:
        calculate_quote_summary(
            base_cost_total=Decimal("1000.00"),
            target_margin_pct=Decimal("105.00"),
        )
    assert margin_exc.value.code == "QUOTE_INVALID_TARGET_MARGIN"

    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with factory() as session:
        with pytest.raises(AppError) as missing_exc:
            await decide_approval_request(
                session,
                approval_id=uuid.uuid4(),
                decision="APPROVED",
                decided_by_user_id=uuid.uuid4(),
            )
        assert missing_exc.value.code == "APPROVAL_NOT_FOUND"


async def test_ingestion_empty_file_and_worker_retry_to_failed() -> None:
    store = InMemoryObjectStore()
    with pytest.raises(AppError) as empty_exc:
        await validate_and_stage_upload(
            store=store,
            filename="empty.txt",
            mime_type="text/plain",
            content=b"",
        )
    assert empty_exc.value.code == "INGESTION_EMPTY_FILE"

    with pytest.raises(KeyError):
        await store.get("documents/missing.txt")

    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)
    now = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)

    async with factory() as session:
        msg = EmailOutbox(
            message_key="retry-msg-1",
            to_email="ops@scopeguard.local",
            locale="en",
            subject="Retry test",
            body_text="body",
            body_html="<p>body</p>",
            status="PENDING",
            attempts=1,
            max_attempts=2,
            next_attempt_at=now,
        )
        session.add(msg)
        await session.commit()

        await process_outbox_batch(session, sender=_FailingSender(), now=now)
        await session.commit()

        refreshed = (
            await session.execute(select(EmailOutbox).where(EmailOutbox.id == msg.id))
        ).scalar_one()
        assert refreshed.status == "FAILED"
        assert refreshed.attempts == 2
        assert refreshed.last_error is not None
        assert refreshed.next_attempt_at <= now + timedelta(seconds=1)
