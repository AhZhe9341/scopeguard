# Changelog

All notable changes to ScopeGuard are documented in this file.

## [1.1.0] - 2026-12-14

### Added
- Guided 4-step governance workflow bar (`WorkflowStepper`) showing completed, current, and upcoming steps with one-click navigation and next-step recommendations.
- File selection and drag-and-drop RFP ingestion (`DocumentIngestionSection`) with automatic title/filename/MIME inference, collapsible advanced metadata, and one-click sample brief and requirement fillers.
- Margin-vs-guardrail comparison bar (`QuoteGuardrailSection`) with explicit fallback baseline callouts and shortcut navigation to Step 2 when scope evaluation is missing.
- Collapsible reference capability catalog (`CapabilityCatalogPanel`) with category filter chips and clear action, plus floating `ToastBanner` notifications and per-action button loading states.
- Built-in `zh-CN` / `en-US` locale toggle (`i18n.ts`) initialized from user preference and persisted across sessions.

### Fixed
- Separated editable opportunity code input from the active loaded opportunity context (`activeOpportunityCode`) with an explicit pending-load indicator to prevent accidental cross-opportunity edits.
- Formatted structured scope guardrail flags (`code`, `severity`, `requirement`) cleanly and aligned `EvaluateScopeInput` (`document_id`) with the backend contract.
## [1.0.0] - 2026-12-14

### Added
- Pre-sales governance workbench covering capability catalog filtering, RFP document staging and download, deterministic scope risk evaluation, quote margin guardrails, and role-based approval queue decisions.
- Local SQLite development launcher (`start-local-sqlite.ps1`) with `.env.local` credential loading, port conflict checks, and optional Next.js cache cleanup.
- Unified GitHub Actions CI pipeline (`ScopeGuard V1 CI`) enforcing backend lint, strict typing, module DAG boundaries, PostgreSQL migration and coverage gates, and frontend verification.

### Security
- Session authentication backed by `HttpOnly` (`SameSite=Lax`) cookies, login rate limiting, audit logging, and session-bound HMAC-SHA256 CSRF protection recovered across browser tabs and reloads via `/api/auth/me`.
- Strict CORS origin, HTTP method, and request header allowlists rejecting wildcards and malformed origin URLs containing paths, queries, fragments, or credentials.

### Fixed
- Synchronized quote guardrail status badges and approval gate labels with approval decisions in real time.
- Isolated editable opportunity code input from the active loaded opportunity context to prevent cross-opportunity writes before reloading context.
