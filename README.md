# ScopeGuard V1

B2B pre-sales governance platform built with **FastAPI**, **SQLAlchemy 2.0 (async)**, **Alembic**, **Pydantic v2**, **PostgreSQL** (with **SQLite** supported for quick local development), and **S3/MinIO-compatible object storage**, paired with a **Next.js + TypeScript + Vitest** governance workbench.

## Architecture & Module DAG

The backend is split into 6 domain modules enforced as a strict unidirectional acyclic graph via `import-linter`:

```text
approval_workflow
  └── quoting_workbench
        └── scope_analysis
              └── document_ingestion
                    └── capability_catalog
                          └── identity_auth
```

Shared primitives under `backend/app/core/`:
- **Auth & Security**: Argon2id password hashing, opaque cookie sessions, CSRF protection (`X-CSRF-Token`), and login rate limiting.
- **Reliability & Audit**: `Idempotency-Key` replay/conflict handling, immutable audit logs, `X-Request-ID` tracing headers, layered `/health/live` & `/health/ready` probes, and an outbox worker (`python -m app.worker`).
- **Object Storage**: Async AWS SigV4 `S3ObjectStore` (MinIO / AWS S3 compatible) with in-memory fallback (`OBJECT_STORE_BACKEND=memory|s3`).

Frontend governance workbench under `frontend/`:
- **Typed API Client (`src/lib/governance-api.ts`)**: Covers authentication, capability catalog, RFP document upload/list/download/remove (`DELETE /api/documents/{document_id}`), scope evaluation, quote guardrail calculation, and approval queue decisions.
- **Workflow Helpers & UI (`src/lib/governance-workflow.ts`, `src/app/page.tsx`)**: Role-based approval guard, scope risk summary, currency formatting, capability category filtering, document payload normalization, `zh-CN` / `en-US` localization, and password visibility toggle on sign-in.

## Local Development

### Quick Launch & Verification (Windows PowerShell)

```powershell
# Launch backend (SQLite .local_dev.db on :8000) and frontend (:3000) in separate windows
.\scripts\dev.ps1

# Run full backend + frontend CI quality gates locally
.\scripts\verify.ps1
```

### Backend

```bash
cd backend
cp .env.example .env
uv sync --extra dev --frozen
```

#### 1. Database Migrations & Baseline Seed

```bash
# Run PostgreSQL migrations
uv run alembic upgrade head

# Offline DDL verification (no running PostgreSQL required)
uv run alembic upgrade a831c2c715b5:head --sql

# Idempotently seed initial ADMIN user and baseline capability catalog
SEED_ADMIN_EMAIL=admin@scopeguard.local \
SEED_ADMIN_PASSWORD="ChangeMeStrongPass#2026" \
uv run python -m app.seed
```

> **Quick local SQLite fallback:** If you run locally against a SQLite database file (such as `.local_dev.db`) without PostgreSQL, set `DATABASE_URL=sqlite+aiosqlite:///./.local_dev.db` before starting `uvicorn`.

#### 2. Run API Server & Outbox Worker

```bash
# FastAPI server (Swagger UI at http://localhost:8000/docs)
uv run uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8000 --reload

# Background outbox worker (separate terminal)
uv run python -m app.worker
```

### Frontend

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm test -- --run
pnpm typecheck
pnpm lint
pnpm build
```

> **Local API proxy:** `frontend/next.config.ts` rewrites `/api/:path*` to `API_PROXY_TARGET` (defaulting to `[http://127.0.0.1:8000](http://127.0.0.1:8000)`) so browser sessions and API calls stay same-origin during local development.

### Docker Compose (Full Stack)

```bash
docker compose up --build -d
docker compose exec backend alembic upgrade head
docker compose exec -e SEED_ADMIN_PASSWORD="ChangeMeStrongPass#2026" backend python -m app.seed
```

## Quality Gates

Local commands mirroring `.github/workflows/ci.yml`:

```bash
cd backend
uv run ruff check app alembic tests
uv run ruff format --check app alembic tests
uv run mypy app
uv run lint-imports
uv run pytest tests -v --cov=app --cov-branch --cov-fail-under=85
```

Critical domain engines (`scope_analysis/service.py`, `quoting_workbench/service.py`, `approval_workflow/service.py`) are enforced at **>= 95%** line and branch coverage in CI.
