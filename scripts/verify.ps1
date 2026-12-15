$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$env:PATH = "C:\Program Files\nodejs;$env:PATH"

Write-Host "=== [1/2] Backend Quality Gates ===" -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "backend")
try {
    .\.venv\Scripts\ruff.exe format --check app alembic tests
    if ($LASTEXITCODE -ne 0) { throw "ruff format --check failed. Run: .\.venv\Scripts\ruff.exe format app alembic tests" }

    .\.venv\Scripts\ruff.exe check app alembic tests
    if ($LASTEXITCODE -ne 0) { throw "ruff check failed" }

    .\.venv\Scripts\mypy.exe app
    if ($LASTEXITCODE -ne 0) { throw "mypy failed" }

    .\.venv\Scripts\lint-imports.exe
    if ($LASTEXITCODE -ne 0) { throw "import-linter DAG check failed" }

    .\.venv\Scripts\python.exe -m pytest tests -q
    if ($LASTEXITCODE -ne 0) { throw "pytest failed" }
} finally {
    Pop-Location
}

Write-Host "=== [2/2] Frontend Quality Gates ===" -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "frontend")
try {
    npm.cmd test
    if ($LASTEXITCODE -ne 0) { throw "vitest failed" }

    npm.cmd run typecheck
    if ($LASTEXITCODE -ne 0) { throw "tsc --noEmit failed" }

    npm.cmd run lint
    if ($LASTEXITCODE -ne 0) { throw "next lint failed" }
} finally {
    Pop-Location
}

Write-Host "All local quality gates passed." -ForegroundColor Green