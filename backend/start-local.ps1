# Optional local development database. Keep PostgreSQL settings intact.
$ErrorActionPreference = 'Stop'
$previous = @{}
foreach ($name in 'APP_ENV','DATABASE_URL','SESSION_COOKIE_SECURE','CORS_ORIGINS','COLLABSPACE_UPLOAD_DIR') {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name)
}
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot '.venv311\Scripts\python.exe'
    $env:APP_ENV = 'development'
    $env:DATABASE_URL = 'sqlite:///./collabspace-local.db'
    $env:SESSION_COOKIE_SECURE = 'false'
    $env:CORS_ORIGINS = 'http://localhost:5173'
    $env:COLLABSPACE_UPLOAD_DIR = Join-Path $PSScriptRoot 'uploads/local'
    & $python -m alembic upgrade head
    if ($LASTEXITCODE -ne 0) { throw 'Local migration failed' }
    & $python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
} finally {
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name])
    }
    Pop-Location
}
