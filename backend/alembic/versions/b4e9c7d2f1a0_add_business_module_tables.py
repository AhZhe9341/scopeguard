"""add_business_module_tables

Revision ID: b4e9c7d2f1a0
Revises: a831c2c715b5
Create Date: 2026-12-11 09:55:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b4e9c7d2f1a0"
down_revision: str | Sequence[str] | None = "a831c2c715b5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _now_default() -> sa.TextClause:
    bind = op.get_bind()
    if bind is not None and bind.dialect.name == "sqlite":
        return sa.text("CURRENT_TIMESTAMP")
    return sa.text("now()")


def upgrade() -> None:
    op.create_table(
        "capability_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("base_effort_days", sa.Numeric(precision=8, scale=2), nullable=False),
        sa.Column("unit_daily_rate", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("min_margin_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column(
            "required_roles",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "tags",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_capability_items_code", "capability_items", ["code"], unique=True)
    op.create_index("ix_capability_items_category", "capability_items", ["category"], unique=False)
    op.create_index(
        "ix_capability_items_is_active", "capability_items", ["is_active"], unique=False
    )

    op.create_table(
        "ingestion_documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("opportunity_code", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=128), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False),
        sa.Column("sha256_hex", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("extracted_text", sa.Text(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("uploaded_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_ingestion_documents_opportunity_code",
        "ingestion_documents",
        ["opportunity_code"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_documents_sha256_hex",
        "ingestion_documents",
        ["sha256_hex"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_documents_status",
        "ingestion_documents",
        ["status"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_documents_uploaded_by_user_id",
        "ingestion_documents",
        ["uploaded_by_user_id"],
        unique=False,
    )

    op.create_table(
        "scope_assessments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("opportunity_code", sa.String(length=64), nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("risk_level", sa.String(length=24), nullable=False),
        sa.Column("total_effort_days", sa.Numeric(precision=8, scale=2), nullable=False),
        sa.Column("estimated_base_cost", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column(
            "matched_capabilities",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "guardrail_flags",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["document_id"], ["ingestion_documents.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_scope_assessments_opportunity_code",
        "scope_assessments",
        ["opportunity_code"],
        unique=False,
    )
    op.create_index(
        "ix_scope_assessments_document_id",
        "scope_assessments",
        ["document_id"],
        unique=False,
    )
    op.create_index(
        "ix_scope_assessments_risk_level",
        "scope_assessments",
        ["risk_level"],
        unique=False,
    )

    op.create_table(
        "quote_drafts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("opportunity_code", sa.String(length=64), nullable=False),
        sa.Column("assessment_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("currency", sa.String(length=8), nullable=False),
        sa.Column("base_cost_total", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("discount_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("quoted_total", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("margin_pct", sa.Numeric(precision=6, scale=2), nullable=False),
        sa.Column("requires_approval", sa.Boolean(), nullable=False),
        sa.Column(
            "line_items",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["assessment_id"], ["scope_assessments.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_quote_drafts_opportunity_code",
        "quote_drafts",
        ["opportunity_code"],
        unique=False,
    )
    op.create_index(
        "ix_quote_drafts_assessment_id",
        "quote_drafts",
        ["assessment_id"],
        unique=False,
    )
    op.create_index("ix_quote_drafts_status", "quote_drafts", ["status"], unique=False)

    op.create_table(
        "approval_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("opportunity_code", sa.String(length=64), nullable=False),
        sa.Column("subject_type", sa.String(length=32), nullable=False),
        sa.Column("subject_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column(
            "context_snapshot",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("requested_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("decided_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("decision_comment", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=_now_default(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["requested_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["decided_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_approval_requests_opportunity_code",
        "approval_requests",
        ["opportunity_code"],
        unique=False,
    )
    op.create_index(
        "ix_approval_requests_subject_id",
        "approval_requests",
        ["subject_id"],
        unique=False,
    )
    op.create_index("ix_approval_requests_status", "approval_requests", ["status"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_approval_requests_status", table_name="approval_requests")
    op.drop_index("ix_approval_requests_subject_id", table_name="approval_requests")
    op.drop_index("ix_approval_requests_opportunity_code", table_name="approval_requests")
    op.drop_table("approval_requests")

    op.drop_index("ix_quote_drafts_status", table_name="quote_drafts")
    op.drop_index("ix_quote_drafts_assessment_id", table_name="quote_drafts")
    op.drop_index("ix_quote_drafts_opportunity_code", table_name="quote_drafts")
    op.drop_table("quote_drafts")

    op.drop_index("ix_scope_assessments_risk_level", table_name="scope_assessments")
    op.drop_index("ix_scope_assessments_document_id", table_name="scope_assessments")
    op.drop_index("ix_scope_assessments_opportunity_code", table_name="scope_assessments")
    op.drop_table("scope_assessments")

    op.drop_index("ix_ingestion_documents_uploaded_by_user_id", table_name="ingestion_documents")
    op.drop_index("ix_ingestion_documents_status", table_name="ingestion_documents")
    op.drop_index("ix_ingestion_documents_sha256_hex", table_name="ingestion_documents")
    op.drop_index("ix_ingestion_documents_opportunity_code", table_name="ingestion_documents")
    op.drop_table("ingestion_documents")

    op.drop_index("ix_capability_items_is_active", table_name="capability_items")
    op.drop_index("ix_capability_items_category", table_name="capability_items")
    op.drop_index("ix_capability_items_code", table_name="capability_items")
    op.drop_table("capability_items")
