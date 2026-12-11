import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, utc_timestamp_default


class ScopeAssessment(Base):
    """Deterministic scope & guardrail assessment snapshot for an opportunity."""

    __tablename__ = "scope_assessments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    opportunity_code: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ingestion_documents.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False, default="LOW", index=True)
    total_effort_days: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    estimated_base_cost: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    matched_capabilities: Mapped[list[dict[str, object]]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    guardrail_flags: Mapped[list[dict[str, object]]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=utc_timestamp_default(), nullable=False
    )
