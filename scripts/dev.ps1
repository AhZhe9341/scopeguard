$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"

$backendCmd = "Set-Location '$BackendDir'; `$env:DATABASE_URL='sqlite+aiosqlite:///./.local_dev.db'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"
$frontendCmd = "`$env:PATH='C:\Program Files\nodejs;' + `$env:PATH; Set-Location '$FrontendDir'; npm.cmd run dev"

Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCmd

Write-Host "Launched ScopeGuard backend (http://127.0.0.1:8000) and frontend (http://127.0.0.1:3000) in separate windows." -ForegroundColor Green