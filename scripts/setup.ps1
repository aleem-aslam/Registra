# One-time setup: creates .env and random Docker secrets if they do not exist.
# Usage:  .\scripts\setup.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function New-RandomSecret([int]$length) {
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $bytes = New-Object byte[] $length
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

if (-not (Test-Path '.env')) {
    Copy-Item '.env.example' '.env'
    Write-Host 'Created .env from .env.example' -ForegroundColor Green
} else {
    Write-Host '.env already exists (kept)'
}

New-Item -ItemType Directory -Force 'secrets' | Out-Null
$secrets = @{ 'db_password.txt' = 32; 'jwt_secret.txt' = 64; 'grafana_admin_password.txt' = 20 }
foreach ($name in $secrets.Keys) {
    $path = Join-Path 'secrets' $name
    if (Test-Path $path) {
        Write-Host "secrets/$name already exists (kept)"
    } else {
        # Write without a trailing newline or BOM
        [System.IO.File]::WriteAllText((Join-Path $root $path), (New-RandomSecret $secrets[$name]))
        Write-Host "Generated secrets/$name" -ForegroundColor Green
    }
}

Write-Host ''
Write-Host 'Setup complete. Start the platform with:' -ForegroundColor Cyan
Write-Host '  docker compose up -d --build'
