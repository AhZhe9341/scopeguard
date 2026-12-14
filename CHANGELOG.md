# Changelog

All notable changes to ScopeGuard are documented in this file.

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
