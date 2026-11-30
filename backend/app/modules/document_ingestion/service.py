import hashlib
import re
import uuid
from dataclasses import dataclass
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.modules.document_ingestion.models import IngestionDocument

MAX_UPLOAD_BYTES: int = 25 * 1024 * 1024  # 25 MiB
ALLOWED_MIME_TYPES: frozenset[str] = frozenset(
    {
        "application/pdf",
        "text/plain",
        "text/markdown",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }
)


class ObjectStore(Protocol):
    async def put(self, *, key: str, data: bytes, content_type: str) -> None: ...

    async def get(self, key: str) -> bytes: ...


class InMemoryObjectStore:
    """In-memory object store for unit tests and local dry runs."""

    def __init__(self) -> None:
        self._blobs: dict[str, bytes] = {}

    async def put(self, *, key: str, data: bytes, content_type: str) -> None:
        _ = content_type
        self._blobs[key] = bytes(data)

    async def get(self, key: str) -> bytes:
        if key not in self._blobs:
            raise KeyError(f"Object not found: {key}")
        return bytes(self._blobs[key])


@dataclass(frozen=True, slots=True)
class StagedUpload:
    filename: str
    mime_type: str
    byte_size: int
    sha256_hex: str
    storage_key: str


def _sanitize_filename(filename: str) -> str:
    base_name = filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1].strip()
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base_name)
    return cleaned[:180] or "document.bin"


async def validate_and_stage_upload(
    *,
    store: ObjectStore,
    filename: str,
    mime_type: str,
    content: bytes,
) -> StagedUpload:
    normalized_mime = mime_type.strip().lower()
    if normalized_mime not in ALLOWED_MIME_TYPES:
        raise AppError(
            code="INGESTION_UNSUPPORTED_TYPE",
            message=f"Unsupported document MIME type: '{normalized_mime}'.",
            status_code=415,
        )

    byte_size = len(content)
    if byte_size == 0:
        raise AppError(
            code="INGESTION_EMPTY_FILE",
            message="Uploaded document must not be empty.",
            status_code=400,
        )
    if byte_size > MAX_UPLOAD_BYTES:
        raise AppError(
            code="INGESTION_FILE_TOO_LARGE",
            message=f"Uploaded file exceeds maximum allowed size of {MAX_UPLOAD_BYTES} bytes.",
            status_code=413,
        )

    sha256_hex = hashlib.sha256(content).hexdigest()
    safe_name = _sanitize_filename(filename)
    storage_key = f"documents/{uuid.uuid4().hex}/{safe_name}"

    await store.put(key=storage_key, data=content, content_type=normalized_mime)

    return StagedUpload(
        filename=safe_name,
        mime_type=normalized_mime,
        byte_size=byte_size,
        sha256_hex=sha256_hex,
        storage_key=storage_key,
    )


async def list_documents_by_opportunity(
    session: AsyncSession,
    *,
    opportunity_code: str,
) -> list[IngestionDocument]:
    normalized_opp = opportunity_code.strip().upper()
    if not normalized_opp:
        return []
    stmt = (
        select(IngestionDocument)
        .where(IngestionDocument.opportunity_code == normalized_opp)
        .order_by(IngestionDocument.created_at.desc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def get_document_for_user(
    session: AsyncSession,
    *,
    document_id: uuid.UUID,
) -> IngestionDocument | None:
    stmt = select(IngestionDocument).where(IngestionDocument.id == document_id)
    return (await session.execute(stmt)).scalar_one_or_none()
