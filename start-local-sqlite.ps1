Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvUvicorn = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"
$VenvAlembic = Join-Path $BackendDir ".venv\Scripts\alembic.exe"

$NodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
$NodeExe = if ($NodeCmd) { $NodeCmd.Source } else { "C:\Program Files\nodejs\node.exe" }

if (-not (Test-Path $VenvPython)) {
    throw "Backend virtualenv not found at $VenvPython"
}
if (-not (Test-Path $NodeExe)) {
    throw "Node.js not found at $NodeExe"
}

$env:APP_ENV = "development"
$env:DATABASE_URL = "sqlite+aiosqlite:///./.local_dev.db"
$env:OBJECT_STORE_BACKEND = "memory"
$env:SEED_ADMIN_EMAIL = "admin@scopeguard.local"
$env:SEED_ADMIN_PASSWORD = "LocalDevAdminPassword123!"
$env:NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000"

Push-Location $BackendDir
try {
    & $VenvAlembic upgrade head
    & $VenvPython -m app.seed
} finally {
    Pop-Location
}

$beProc = Start-Process -FilePath $VenvUvicorn `
    -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload" `
    -WorkingDirectory $BackendDir `
    -PassThru

$feProc = Start-Process -FilePath $NodeExe `
    -ArgumentList "node_modules\next\dist\bin\next", "dev", "-p", "3000" `
    -WorkingDirectory $FrontendDir `
    -PassThru

Write-Host "ScopeGuard running locally (SQLite):"
Write-Host "  Backend:  http://127.0.0.1:8000 (docs: http://127.0.0.1:8000/docs)"
Write-Host "  Frontend: http://127.0.0.1:3000"
Write-Host "  Demo Admin: admin@scopeguard.local / LocalDevAdminPassword123!"
Write-Host "Press Ctrl+C to stop both servers."

try {
    Wait-Process -Id $beProc.Id, $feProc.Id
} finally {
    if ($feProc -and -not $feProc.HasExited) {
        Stop-Process -Id $feProc.Id -Force -ErrorAction SilentlyContinue
    }
    if ($beProc -and -not $beProc.HasExited) {
        Stop-Process -Id $beProc.Id -Force -ErrorAction SilentlyContinue
    }
}
