import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.core.models
import app.modules.identity_auth.models
from app.core.audit import record_audit_log
from app.core.database import Base
from app.core.errors import AppError
from app.core.idempotency import execute_idempotent


async def _make_session_factory() -> async_sessionmaker[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(bind=engine, expire_on_commit=False)


async def test_record_audit_log_persists_entry() -> None:
    factory = await _make_session_factory()
    actor_id = uuid.uuid4()

    async with factory() as session:
        entry = await record_audit_log(
            session,
            module="identity_auth",
            entity_type="user",
            entity_id=str(actor_id),
            action="USER_LOGIN",
            actor_user_id=actor_id,
            before_state={"active": True},
            after_state={"active": True, "logged_in": True},
        )
        await session.commit()

        rows = list((await session.execute(select(app.core.models.AuditLog))).scalars().all())
        assert len(rows) == 1
        assert rows[0].id == entry.id
        assert rows[0].action == "USER_LOGIN"


async def test_execute_idempotent_replays_and_rejects_payload_mismatch() -> None:
    factory = await _make_session_factory()
    actor_id = uuid.uuid4()
    calls = 0

    async def _op() -> tuple[int, dict[str, object]]:
        nonlocal calls
        calls += 1
        return 201, {"created": True, "call": calls}

    async with factory() as session:
        status1, body1 = await execute_idempotent(
            session,
            actor_user_id=actor_id,
            scope="auth.invite",
            idempotency_key="idem-key-001",
            request_payload={"email": "a@example.com", "roles": ["PRESALES"]},
            operation=_op,
        )
        await session.commit()
        assert status1 == 201
        assert body1 == {"created": True, "call": 1}
        assert calls == 1

        status2, body2 = await execute_idempotent(
            session,
            actor_user_id=actor_id,
            scope="auth.invite",
            idempotency_key="idem-key-001",
            request_payload={"email": "a@example.com", "roles": ["PRESALES"]},
            operation=_op,
        )
        assert status2 == 201
        assert body2 == {"created": True, "call": 1}
        assert calls == 1

        import pytest

        with pytest.raises(AppError) as exc_info:
            await execute_idempotent(
                session,
                actor_user_id=actor_id,
                scope="auth.invite",
                idempotency_key="idem-key-001",
                request_payload={"email": "b@example.com", "roles": ["PRESALES"]},
                operation=_op,
            )
        assert exc_info.value.code == "IDEMPOTENCY_CONFLICT"
        assert exc_info.value.status_code == 409
