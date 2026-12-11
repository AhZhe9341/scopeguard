param(
    [switch]$CleanNext
)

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

$LocalEnvFile = Join-Path $RepoRoot ".env.local"
if (Test-Path $LocalEnvFile) {
    Get-Content $LocalEnvFile | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith("#") -or ($line -notmatch "^([^=]+)=(.*)$")) {
            return
        }
        $key = $Matches[1].Trim()
        $val = $Matches[2].Trim().Trim('"').Trim("'")
        if (-not (Test-Path "Env:$key") -or [string]::IsNullOrWhiteSpace((Get-Item "Env:$key").Value)) {
            Set-Item -Path "Env:$key" -Value $val
        }
    }
}

foreach ($port in @(8000, 3000)) {
    $existing = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($existing) {
        $pids = ($existing | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
        throw "Port $port is already in use by PID(s): $pids. Stop existing server(s) before starting."
    }
}

if ($CleanNext) {
    $NextCacheDir = Join-Path $FrontendDir ".next"
    if (Test-Path $NextCacheDir) {
        Remove-Item -Path $NextCacheDir -Recurse -Force
    }
}

$env:APP_ENV = "development"
$env:DATABASE_URL = "sqlite+aiosqlite:///./.local_dev.db"
$env:OBJECT_STORE_BACKEND = "memory"
if (-not $env:SEED_ADMIN_EMAIL) { $env:SEED_ADMIN_EMAIL = "admin@scopeguard.local" }
if (-not $env:SEED_ADMIN_PASSWORD) {
    throw "SEED_ADMIN_PASSWORD is not set. Define it in environment or untracked .env.local (min 12 chars)."
}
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
Write-Host "  Seed Admin: $($env:SEED_ADMIN_EMAIL) (password loaded from SEED_ADMIN_PASSWORD / .env.local)"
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
