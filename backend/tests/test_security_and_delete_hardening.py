import hashlib
import uuid
from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings
from app.core.database import Base, get_db_session
from app.core.errors import AppError
from app.main import create_app
from app.modules.document_ingestion.models import IngestionDocument
from app.modules.document_ingestion.router import get_object_store
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


def test_staging_requires_secure_session_cookie() -> None:
    settings = Settings(
        app_env="staging",
        database_url="sqlite+aiosqlite:///:memory:",
        session_cookie_secure=False,
    )
    with pytest.raises(ValueError, match="SESSION_COOKIE_SECURE must be true in staging"):
        settings.validate_startup_invariants()


class _FailingDeleteStore:
    async def put(self, *, key: str, data: bytes, content_type: str) -> None:
        return None

    async def get(self, key: str) -> bytes:
        return b"sample"

    async def delete(self, key: str) -> None:
        raise AppError(
            code="STORAGE_DELETE_FAILED",
            message="Simulated object storage failure",
            status_code=502,
        )


async def test_document_delete_rbac_csrf_and_storage_failure_rollback() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    admin_id = uuid.uuid4()
    doc_id = uuid.uuid4()
    async with factory() as seed_session:
        seed_session.add_all(
            [
                User(
                    id=admin_id,
                    email="admin@scopeguard.local",
                    full_name="Admin",
                    password_hash=await hash_password_async("AdminPass#2026"),
                    roles=["ADMIN"],
                    is_active=True,
                ),
                User(
                    email="finance@scopeguard.local",
                    full_name="Finance Only",
                    password_hash=await hash_password_async("FinancePass#2026"),
                    roles=["FINANCE"],
                    is_active=True,
                ),
                IngestionDocument(
                    id=doc_id,
                    opportunity_code="OPP-SEC-01",
                    title="Security RFP",
                    filename="rfp.txt",
                    mime_type="text/plain",
                    byte_size=6,
                    sha256_hex=hashlib.sha256(b"sample").hexdigest(),
                    storage_key="uploads/sec-rfp.txt",
                    status="READY",
                    extracted_text="sample",
                    uploaded_by_user_id=admin_id,
                ),
            ]
        )
        await seed_session.commit()

    app = create_app()

    async def _override_session() -> AsyncGenerator[AsyncSession, None]:
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db_session] = _override_session
    app.dependency_overrides[get_object_store] = lambda: _FailingDeleteStore()

    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Unauthenticated -> 401/403
            anon = await client.delete(f"/api/documents/{doc_id}")
            assert anon.status_code in {401, 403}

            # 2. Unauthorized role (FINANCE) -> 403
            fin_login = await client.post(
                "/api/auth/login",
                json={"email": "finance@scopeguard.local", "password": "FinancePass#2026"},
            )
            assert fin_login.status_code == 200
            fin_csrf = fin_login.json()["csrf_token"]
            fin_del = await client.delete(
                f"/api/documents/{doc_id}",
                headers={"X-CSRF-Token": fin_csrf},
            )
            assert fin_del.status_code == 403

            # 3. Authorized role (ADMIN) without CSRF -> 403
            admin_login = await client.post(
                "/api/auth/login",
                json={"email": "admin@scopeguard.local", "password": "AdminPass#2026"},
            )
            assert admin_login.status_code == 200
            admin_csrf = admin_login.json()["csrf_token"]
            no_csrf = await client.delete(f"/api/documents/{doc_id}")
            assert no_csrf.status_code == 403

            # 4. Storage failure rolls back DB deletion
            failed_del = await client.delete(
                f"/api/documents/{doc_id}",
                headers={"X-CSRF-Token": admin_csrf},
            )
            assert failed_del.status_code == 502

        async with factory() as check_session:
            still_there = (
                await check_session.execute(
                    select(IngestionDocument).where(IngestionDocument.id == doc_id)
                )
            ).scalar_one_or_none()
            assert still_there is not None
    finally:
        await engine.dispose()
