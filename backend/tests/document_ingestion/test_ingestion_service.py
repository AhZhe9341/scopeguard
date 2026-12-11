import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.core.models
import app.modules.identity_auth.models  # noqa: F401
from app.core.database import Base
from app.core.errors import AppError
from app.modules.document_ingestion.models import IngestionDocument
from app.modules.document_ingestion.service import (
    get_document_for_user,
    list_documents_by_opportunity,
    validate_and_stage_upload,
)
from app.modules.document_ingestion.storage import InMemoryObjectStore


async def _make_session_factory() -> async_sessionmaker[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(bind=engine, expire_on_commit=False)


async def test_validate_and_stage_upload_and_store_roundtrip() -> None:
    store = InMemoryObjectStore()
    content = b"# Enterprise RFP\nNeed SSO, RBAC, and audit trail."

    staged = await validate_and_stage_upload(
        store=store,
        filename="rfp-2026.md",
        mime_type="text/markdown",
        content=content,
    )
    assert staged.byte_size == len(content)
    assert len(staged.sha256_hex) == 64
    assert staged.storage_key.startswith("documents/")
    assert await store.get(staged.storage_key) == content


async def test_rejects_disallowed_mime_and_oversized_file() -> None:
    store = InMemoryObjectStore()

    with pytest.raises(AppError) as mime_exc:
        await validate_and_stage_upload(
            store=store,
            filename="payload.exe",
            mime_type="application/x-msdownload",
            content=b"MZ...",
        )
    assert mime_exc.value.code == "INGESTION_UNSUPPORTED_TYPE"
    assert mime_exc.value.status_code == 415

    oversized = b"a" * (25 * 1024 * 1024 + 1)
    with pytest.raises(AppError) as size_exc:
        await validate_and_stage_upload(
            store=store,
            filename="huge.pdf",
            mime_type="application/pdf",
            content=oversized,
        )
    assert size_exc.value.code == "INGESTION_FILE_TOO_LARGE"
    assert size_exc.value.status_code == 413


async def test_document_queries_by_opportunity_and_id() -> None:
    factory = await _make_session_factory()
    user_id = uuid.uuid4()

    async with factory() as session:
        doc = IngestionDocument(
            opportunity_code="OPP-2026-001",
            title="Acme RFP",
            filename="acme.pdf",
            mime_type="application/pdf",
            byte_size=1024,
            sha256_hex="0" * 64,
            storage_key="documents/opp-2026-001/acme.pdf",
            status="READY",
            uploaded_by_user_id=user_id,
        )
        session.add(doc)
        await session.commit()

        docs = await list_documents_by_opportunity(session, opportunity_code="opp-2026-001")
        assert [d.id for d in docs] == [doc.id]

        fetched = await get_document_for_user(session, document_id=doc.id)
        assert fetched is not None
        assert fetched.title == "Acme RFP"
