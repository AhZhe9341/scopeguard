import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.database import Base, get_db_session
from app.main import create_app
from app.modules.document_ingestion.models import IngestionDocument
from app.modules.document_ingestion.router import get_object_store
from app.modules.document_ingestion.service import InMemoryObjectStore
from app.modules.identity_auth.models import User
from app.modules.identity_auth.security import hash_password_async


async def test_document_download_roundtrip_and_error_guards() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    user_id = uuid.uuid4()
    orphan_doc_id = uuid.uuid4()

    async with factory() as seed:
        seed.add(
            User(
                id=user_id,
                email="reader@scopeguard.local",
                full_name="Presales Reader",
                password_hash=await hash_password_async("ReaderPass#2026"),
                roles=["PRESALES"],
                is_active=True,
            )
        )
        seed.add(
            IngestionDocument(
                id=orphan_doc_id,
                opportunity_code="OPP-ORPHAN",
                title="Missing Blob Doc",
                filename="missing.txt",
                mime_type="text/plain",
                byte_size=12,
                sha256_hex="0" * 64,
                storage_key="documents/nonexistent/missing.txt",
                status="READY",
                extracted_text="placeholder",
                uploaded_by_user_id=user_id,
            )
        )
        await seed.commit()

    app = create_app()
    isolated_store = InMemoryObjectStore()

    async def _override_session():  # type: ignore[no-untyped-def]
        async with factory() as s:
            yield s
            await s.commit()

    app.dependency_overrides[get_db_session] = _override_session
    app.dependency_overrides[get_object_store] = lambda: isolated_store

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Unauthenticated request is rejected
        unauth = await client.get(f"/api/documents/{orphan_doc_id}/download")
        assert unauth.status_code == 401

        # 2. Authenticate
        login = await client.post(
            "/api/auth/login",
            json={"email": "reader@scopeguard.local", "password": "ReaderPass#2026"},
        )
        assert login.status_code == 200
        csrf = login.json()["csrf_token"]

        # 3. Upload a document then download it back
        content_text = "# ScopeGuard RFP\nRequires SAML SSO and audit logs."
        upload = await client.post(
            "/api/documents",
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": "dl-test-1"},
            json={
                "opportunity_code": "opp-dl-01",
                "title": "Downloadable RFP",
                "filename": "rfp_spec.md",
                "mime_type": "text/markdown",
                "content_text": content_text,
            },
        )
        assert upload.status_code == 201
        doc_id = upload.json()["id"]

        download = await client.get(f"/api/documents/{doc_id}/download")
        assert download.status_code == 200
        assert download.content == content_text.encode("utf-8")
        assert download.headers["content-type"].startswith("text/markdown")
        assert download.headers["content-disposition"] == 'attachment; filename="rfp_spec.md"'
        assert download.headers["x-content-type-options"] == "nosniff"

        # 4. Non-existent DB record returns 404 DOCUMENT_NOT_FOUND
        missing_record = await client.get(f"/api/documents/{uuid.uuid4()}/download")
        assert missing_record.status_code == 404
        assert "DOCUMENT_NOT_FOUND" in missing_record.text

        # 5. DB record exists but blob missing from object store returns 404 DOCUMENT_BLOB_NOT_FOUND
        missing_blob = await client.get(f"/api/documents/{orphan_doc_id}/download")
        assert missing_blob.status_code == 404
        assert "DOCUMENT_BLOB_NOT_FOUND" in missing_blob.text
