import re
import uuid

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_log
from app.core.config import Settings, get_settings
from app.core.database import get_db_session
from app.core.errors import AppError
from app.core.idempotency import execute_idempotent
from app.modules.document_ingestion.models import IngestionDocument
from app.modules.document_ingestion.service import (
    get_document_for_user,
    list_documents_by_opportunity,
    validate_and_stage_upload,
)
from app.modules.document_ingestion.storage import ObjectStore, build_object_store
from app.modules.identity_auth.models import User
from app.modules.identity_auth.router import get_current_user, require_csrf, require_roles

router = APIRouter(prefix="/api/documents", tags=["document-ingestion"])


def get_object_store(settings: Settings = Depends(get_settings)) -> ObjectStore:
    return build_object_store(settings)


def _safe_download_filename(filename: str) -> str:
    base_name = filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1].strip()
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base_name).strip("._")
    return cleaned[:180] or "download.bin"


class CreateDocumentRequest(BaseModel):
    opportunity_code: str = Field(min_length=2, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=3, max_length=128)
    content_text: str = Field(min_length=1)


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    opportunity_code: str
    title: str
    filename: str
    mime_type: str
    byte_size: int
    sha256_hex: str
    storage_key: str
    status: str


class DocumentListResponse(BaseModel):
    items: list[DocumentResponse]


@router.get("", response_model=DocumentListResponse)
async def get_documents(
    opportunity_code: str = Query(min_length=1),
    session: AsyncSession = Depends(get_db_session),
    _current_user: User = Depends(get_current_user),
) -> DocumentListResponse:
    docs = await list_documents_by_opportunity(session, opportunity_code=opportunity_code)
    return DocumentListResponse(items=[DocumentResponse.model_validate(d) for d in docs])


@router.get("/{document_id}/download")
async def download_document(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_db_session),
    store: ObjectStore = Depends(get_object_store),
    _current_user: User = Depends(get_current_user),
) -> Response:
    doc = await get_document_for_user(session, document_id=document_id)
    if doc is None:
        raise AppError(
            code="DOCUMENT_NOT_FOUND",
            message="Document not found.",
            status_code=404,
        )

    try:
        content = await store.get(doc.storage_key)
    except KeyError as exc:
        raise AppError(
            code="DOCUMENT_BLOB_NOT_FOUND",
            message="Document content is unavailable in object storage.",
            status_code=404,
        ) from exc

    safe_name = _safe_download_filename(doc.filename)
    return Response(
        content=content,
        media_type=doc.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "",
    response_model=DocumentResponse,
    status_code=201,
    dependencies=[Depends(require_csrf)],
)
async def create_document(
    payload: CreateDocumentRequest,
    response: Response,
    idempotency_key: str = Header(alias="Idempotency-Key"),
    session: AsyncSession = Depends(get_db_session),
    store: ObjectStore = Depends(get_object_store),
    user: User = Depends(require_roles("PRESALES", "SALES_LEAD", "DELIVERY_LEAD", "ADMIN")),
) -> DocumentResponse:
    normalized_opp = payload.opportunity_code.strip().upper()
    raw_bytes = payload.content_text.encode("utf-8")
    request_dict: dict[str, object] = {
        "opportunity_code": normalized_opp,
        "title": payload.title.strip(),
        "filename": payload.filename.strip(),
        "mime_type": payload.mime_type.strip().lower(),
        "content_text": payload.content_text,
    }

    async def _run_upload() -> tuple[int, dict[str, object]]:
        staged = await validate_and_stage_upload(
            store=store,
            filename=payload.filename,
            mime_type=payload.mime_type,
            content=raw_bytes,
        )
        doc = IngestionDocument(
            opportunity_code=normalized_opp,
            title=payload.title.strip(),
            filename=staged.filename,
            mime_type=staged.mime_type,
            byte_size=staged.byte_size,
            sha256_hex=staged.sha256_hex,
            storage_key=staged.storage_key,
            status="READY",
            extracted_text=payload.content_text,
            uploaded_by_user_id=user.id,
        )
        session.add(doc)
        await session.flush()

        await record_audit_log(
            session,
            module="document_ingestion",
            entity_type="ingestion_document",
            entity_id=str(doc.id),
            action="DOCUMENT_UPLOADED",
            actor_user_id=user.id,
            after_state={
                "opportunity_code": doc.opportunity_code,
                "sha256_hex": doc.sha256_hex,
            },
        )

        body: dict[str, object] = {
            "id": str(doc.id),
            "opportunity_code": doc.opportunity_code,
            "title": doc.title,
            "filename": doc.filename,
            "mime_type": doc.mime_type,
            "byte_size": doc.byte_size,
            "sha256_hex": doc.sha256_hex,
            "storage_key": doc.storage_key,
            "status": doc.status,
        }
        return 201, body

    status_code, body = await execute_idempotent(
        session,
        actor_user_id=user.id,
        scope="documents.create",
        idempotency_key=idempotency_key,
        request_payload=request_dict,
        operation=_run_upload,
    )
    response.status_code = status_code
    return DocumentResponse.model_validate(body)


@router.delete(
    "/{document_id}",
    status_code=204,
    dependencies=[Depends(require_csrf)],
)
async def delete_document(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_db_session),
    store: ObjectStore = Depends(get_object_store),
    user: User = Depends(require_roles("PRESALES", "SALES_LEAD", "DELIVERY_LEAD", "ADMIN")),
) -> Response:
    doc = await get_document_for_user(session, document_id=document_id)
    if doc is None:
        raise AppError(
            code="DOCUMENT_NOT_FOUND",
            message="Document not found.",
            status_code=404,
        )

    storage_key = doc.storage_key
    await record_audit_log(
        session,
        module="document_ingestion",
        entity_type="ingestion_document",
        entity_id=str(doc.id),
        action="DOCUMENT_DELETED",
        actor_user_id=user.id,
        before_state={
            "opportunity_code": doc.opportunity_code,
            "filename": doc.filename,
            "sha256_hex": doc.sha256_hex,
        },
    )
    await session.delete(doc)
    await session.flush()
    await store.delete(storage_key)
    return Response(status_code=204)
