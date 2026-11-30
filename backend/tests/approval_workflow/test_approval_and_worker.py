import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.core.models
import app.modules.capability_catalog.models
import app.modules.document_ingestion.models
import app.modules.identity_auth.models
import app.modules.quoting_workbench.models
import app.modules.scope_analysis.models  # noqa: F401
from app.core.database import Base
from app.core.errors import AppError
from app.core.mailer import ConsoleMemoryEmailSender
from app.core.models import EmailOutbox
from app.modules.approval_workflow.service import (
    create_approval_request,
    decide_approval_request,
)
from app.worker import process_outbox_batch


async def _make_session_factory() -> async_sessionmaker[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(bind=engine, expire_on_commit=False)


async def test_approval_lifecycle_and_final_state_guard() -> None:
    factory = await _make_session_factory()
    requester_id = uuid.uuid4()
    approver_id = uuid.uuid4()
    subject_id = uuid.uuid4()

    async with factory() as session:
        req = await create_approval_request(
            session,
            opportunity_code="OPP-2026-09",
            subject_type="QUOTE_DRAFT",
            subject_id=subject_id,
            reason="Discount reduces gross margin to 14.00%",
            requested_by_user_id=requester_id,
        )
        assert req.status == "PENDING"

        decided = await decide_approval_request(
            session,
            approval_id=req.id,
            decision="APPROVED",
            decided_by_user_id=approver_id,
            comment="Approved for strategic account",
        )
        assert decided.status == "APPROVED"
        assert decided.decided_by_user_id == approver_id

        with pytest.raises(AppError) as exc_info:
            await decide_approval_request(
                session,
                approval_id=req.id,
                decision="REJECTED",
                decided_by_user_id=approver_id,
            )
        assert exc_info.value.code == "APPROVAL_ALREADY_DECIDED"
        assert exc_info.value.status_code == 409


async def test_worker_process_outbox_batch_sends_pending_message() -> None:
    factory = await _make_session_factory()
    sender = ConsoleMemoryEmailSender()
    now = datetime.now(UTC)

    async with factory() as session:
        msg = EmailOutbox(
            message_key="approval-notif-1",
            to_email="approver@scopeguard.local",
            locale="en",
            subject="Approval Required",
            body_text="Please review quote.",
            body_html="<p>Please review quote.</p>",
            status="PENDING",
            attempts=0,
            max_attempts=5,
            next_attempt_at=now,
        )
        session.add(msg)
        await session.commit()

        sent_count = await process_outbox_batch(session, sender=sender, now=now)
        await session.commit()
        assert sent_count == 1
        assert len(sender.sent_messages) == 1

        refreshed = (
            await session.execute(select(EmailOutbox).where(EmailOutbox.id == msg.id))
        ).scalar_one()
        assert refreshed.status == "SENT"
        assert refreshed.attempts == 1
