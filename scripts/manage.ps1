<#
.SYNOPSIS
  Operations helper for the SIS Docker platform.

.EXAMPLE
  .\scripts\manage.ps1 up            # build images and start the stack
  .\scripts\manage.ps1 status        # containers, health and resource usage
  .\scripts\manage.ps1 scale 4       # run 4 API replicas behind the load balancer
  .\scripts\manage.ps1 test          # unit tests + end-to-end smoke tests
  .\scripts\manage.ps1 failover      # stop one API replica and prove the site stays up
  .\scripts\manage.ps1 backup        # PostgreSQL backup into .\backups
  .\scripts\manage.ps1 restore .\backups\sis-20261214-101500.dump
  .\scripts\manage.ps1 logs api      # follow the logs of one service
  .\scripts\manage.ps1 demo          # guided walkthrough of the Docker commands
  .\scripts\manage.ps1 down          # stop the stack (data is kept)
  .\scripts\manage.ps1 reset         # stop the stack AND delete all data volumes
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet('setup', 'up', 'down', 'status', 'logs', 'scale', 'test', 'failover', 'backup', 'restore', 'demo', 'reset', 'help')]
    [string]$Command = 'help',
    [Parameter(Position = 1)]
    [string]$Arg
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Docker Desktop installs the CLI here; add it in case this shell started before the install
$dockerBin = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin'
if ((Test-Path $dockerBin) -and -not (Get-Command docker -ErrorAction SilentlyContinue)) { $env:Path = "$dockerBin;$env:Path" }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI not found. Install Docker Desktop and open a new terminal.' }

function Read-DotEnv {
    $values = @{}
    foreach ($file in '.env.example', '.env') {
        if (Test-Path $file) {
            foreach ($line in Get-Content $file) {
                if ($line -match '^\s*([A-Z_][A-Z0-9_]*)\s*=\s*([^#]*?)\s*(#.*)?$') { $values[$Matches[1]] = $Matches[2] }
            }
        }
    }
    $values
}
$cfg = Read-DotEnv
$port = if ($cfg.HTTP_PORT) { $cfg.HTTP_PORT } else { '8080' }

function Write-Step($text) { Write-Host "`n=== $text ===" -ForegroundColor Cyan }

# Runs a native command; PowerShell 5.1 would otherwise turn progress output on stderr into errors
function Invoke-Native([scriptblock]$Block, [switch]$PassThru) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        if ($PassThru) { & $Block 2>&1 | ForEach-Object { "$_" } }
        else { & $Block 2>&1 | ForEach-Object { "$_" } | Out-Host }
    } finally { $ErrorActionPreference = $prev }
    if ($LASTEXITCODE -ne 0) { throw "Command failed with exit code $LASTEXITCODE" }
}

function Assert-Setup {
    if (-not (Test-Path '.env') -or -not (Test-Path 'secrets\db_password.txt')) {
        Write-Host 'First run: creating .env and secrets...' -ForegroundColor Yellow
        & (Join-Path $PSScriptRoot 'setup.ps1')
    }
}

function Wait-Healthy([int]$TimeoutSeconds = 180) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $rows = docker compose ps --format '{{.Service}}|{{.State}}|{{.Health}}' 2>$null
        $pending = $rows | Where-Object { $_ -and ($_ -notmatch '\|running\|healthy$') -and ($_ -notmatch '\|running\|$') }
        if ($rows -and -not $pending) { return $true }
        Start-Sleep -Seconds 3
    }
    return $false
}

switch ($Command) {
    'setup' { & (Join-Path $PSScriptRoot 'setup.ps1') }

    'up' {
        Assert-Setup
        $env:BUILD_DATE = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
        Write-Step 'Building images and starting containers'
        Invoke-Native { docker compose up -d --build }
        Write-Step 'Waiting for health checks'
        if (Wait-Healthy) { Write-Host 'All services are healthy.' -ForegroundColor Green }
        else { Write-Host 'Some services are not healthy yet. Run: .\scripts\manage.ps1 status' -ForegroundColor Yellow }
        docker compose ps
        Write-Host "`nOpen http://localhost:$port" -ForegroundColor Green
    }

    'down' { Invoke-Native { docker compose down } }

    'status' {
        Write-Step 'Containers'
        docker compose ps --format 'table {{.Name}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
        Write-Step 'Resource usage'
        $names = docker compose ps -q
        if ($names) { docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}' $names }
        Write-Step 'Volumes'
        docker volume ls --filter 'label=com.docker.compose.project=sis'
        Write-Step 'Networks'
        docker network ls --filter 'label=com.docker.compose.project=sis'
    }

    'logs' {
        if ($Arg) { docker compose logs -f --tail 100 $Arg } else { docker compose logs -f --tail 50 }
    }

    'scale' {
        $n = [int]$Arg
        if ($n -lt 1 -or $n -gt 10) { throw 'Usage: manage.ps1 scale <1-10>' }
        Write-Step "Scaling the API to $n replicas"
        Invoke-Native { docker compose up -d --no-recreate --scale "api=$n" api }
        docker compose ps api
        Write-Host "`nNginx and Prometheus discover the new replicas through Docker DNS within ~15 seconds." -ForegroundColor Green
        Write-Host 'Open System status -> Load-balancing test to see the traffic spread.'
    }

    'test' {
        Write-Step 'Unit tests (inside the API test build stage)'
        Invoke-Native -PassThru { docker build --no-cache-filter test --target test --progress plain ./api } |
            Select-String -Pattern '\s(tests|pass|fail) \d+\s*$' | ForEach-Object { $_.Line -replace '^#\d+ [\d.]+ \S+ ', '  ' }
        Write-Host 'Unit tests passed.' -ForegroundColor Green
        Write-Step 'End-to-end smoke tests (from a container on the stack network)'
        $replicas = (docker compose ps -q api | Measure-Object).Count
        $testsDir = (Resolve-Path 'tests').Path
        docker run --rm --network sis_frontend `
            -v "${testsDir}:/tests:ro" `
            -e "ADMIN_PASSWORD=$($cfg.ADMIN_PASSWORD)" -e "VIEWER_PASSWORD=$($cfg.VIEWER_PASSWORD)" `
            -e "EXPECTED_REPLICAS=$replicas" `
            node:24-alpine node /tests/smoke.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Smoke tests failed' }
        Write-Step 'Host access'
        $r = Invoke-WebRequest "http://localhost:$port/healthz" -UseBasicParsing
        Write-Host "PASS  http://localhost:$port is reachable from the host (HTTP $($r.StatusCode))" -ForegroundColor Green
    }

    'failover' {
        $ids = @(docker compose ps -q api)
        if ($ids.Count -lt 2) { throw 'Failover needs at least 2 API replicas. Run: .\scripts\manage.ps1 scale 2' }
        $victim = $ids[0]
        $victimName = docker inspect --format '{{.Name}}' $victim
        Write-Step "Stopping API replica $victimName while sending requests"
        $job = Start-Job -ScriptBlock {
            param($port)
            $ok = 0; $fail = 0
            for ($i = 0; $i -lt 60; $i++) {
                try { Invoke-WebRequest "http://localhost:$port/api/config" -UseBasicParsing -TimeoutSec 5 | Out-Null; $ok++ } catch { $fail++ }
                Start-Sleep -Milliseconds 200
            }
            "$ok|$fail"
        } -ArgumentList $port
        Start-Sleep -Seconds 2
        docker stop $victim | Out-Null
        Write-Host "Stopped $victimName"
        $result = (Receive-Job $job -Wait -AutoRemoveJob) -split '\|'
        Write-Host ("Requests during failover: {0} succeeded, {1} failed" -f $result[0], $result[1]) -ForegroundColor $(if ($result[1] -eq '0') { 'Green' } else { 'Yellow' })
        Write-Step 'Starting the replica again'
        docker start $victim | Out-Null
        docker compose ps api
    }

    'backup' {
        New-Item -ItemType Directory -Force 'backups' | Out-Null
        $name = "sis-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"
        Write-Step "Backing up PostgreSQL to backups\$name"
        Invoke-Native { docker compose exec -T db sh -c "pg_dump -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" --format=custom --file=/tmp/backup.dump" }
        Invoke-Native { docker compose cp "db:/tmp/backup.dump" "backups/$name" }
        docker compose exec -T db rm -f /tmp/backup.dump | Out-Null
        $size = [math]::Round((Get-Item "backups/$name").Length / 1KB, 1)
        Write-Host "Backup complete: backups\$name ($size KB)" -ForegroundColor Green
    }

    'restore' {
        if (-not $Arg -or -not (Test-Path $Arg)) { throw 'Usage: manage.ps1 restore <path-to-.dump>' }
        $answer = Read-Host "This replaces ALL current data with $Arg. Type YES to continue"
        if ($answer -ne 'YES') { Write-Host 'Cancelled.'; return }
        Invoke-Native { docker compose cp $Arg "db:/tmp/restore.dump" }
        Invoke-Native { docker compose exec -T db sh -c "pg_restore -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" --clean --if-exists --no-owner /tmp/restore.dump && rm -f /tmp/restore.dump" }
        # Drop cached query results only; keep revoked-session and lockout keys
        Invoke-Native { docker compose exec -T redis sh -c "redis-cli --scan --pattern 'cache:*' | xargs -r redis-cli DEL" }
        Write-Host 'Restore complete (cache cleared).' -ForegroundColor Green
    }

    'demo' {
        # Walks through the container-management operations listed in the project proposal
        function Pause-Demo { Read-Host "`nPress Enter for the next step" | Out-Null }
        Write-Step '1. Build the images from the Dockerfiles'
        Write-Host '> docker compose build' -ForegroundColor DarkGray
        Invoke-Native { docker compose build }
        Pause-Demo
        Write-Step '2. List the project images'
        Write-Host '> docker images "sis/*"' -ForegroundColor DarkGray
        docker images 'sis/*'
        Pause-Demo
        Write-Step '3. Start the whole stack (port 8080 -> proxy:8080)'
        Write-Host '> docker compose up -d' -ForegroundColor DarkGray
        Invoke-Native { docker compose up -d }
        Wait-Healthy | Out-Null
        Pause-Demo
        Write-Step '4. Running containers and their health'
        Write-Host '> docker compose ps' -ForegroundColor DarkGray
        docker compose ps
        Start-Process "http://localhost:$port"
        Pause-Demo
        Write-Step '5. Container logs (JSON access log from Nginx)'
        Write-Host '> docker compose logs --tail 5 proxy api' -ForegroundColor DarkGray
        docker compose logs --tail 5 proxy api
        Pause-Demo
        Write-Step '6. Scale the API to 3 replicas'
        Write-Host '> docker compose up -d --scale api=3' -ForegroundColor DarkGray
        Invoke-Native { docker compose up -d --no-recreate --scale api=3 api }
        docker compose ps api
        Pause-Demo
        Write-Step '7. Stop and restart the web proxy'
        Write-Host '> docker compose stop proxy ; docker compose start proxy' -ForegroundColor DarkGray
        docker compose stop proxy
        docker compose ps proxy
        docker compose start proxy
        Wait-Healthy | Out-Null
        docker compose ps proxy
        Pause-Demo
        Write-Step '8. Inspect isolation: networks, volumes and secrets'
        Write-Host '> docker network ls ; docker volume ls ; docker compose exec api ls /run/secrets' -ForegroundColor DarkGray
        docker network ls --filter 'label=com.docker.compose.project=sis'
        docker volume ls --filter 'label=com.docker.compose.project=sis'
        docker compose exec api ls -l /run/secrets
        Pause-Demo
        Write-Step '9. Remove a container (Compose recreates it on the next up)'
        Write-Host '> docker compose rm -sf adminer ; docker compose up -d adminer' -ForegroundColor DarkGray
        docker compose rm -sf adminer
        Invoke-Native { docker compose up -d adminer }
        docker compose ps adminer
        Write-Host "`nDemo finished. Scale back with: .\scripts\manage.ps1 scale 2" -ForegroundColor Green
    }

    'reset' {
        $answer = Read-Host 'This stops the stack and DELETES the database, cache and metrics volumes. Type YES to continue'
        if ($answer -ne 'YES') { Write-Host 'Cancelled.'; return }
        Invoke-Native { docker compose down -v --remove-orphans }
        Write-Host 'Stack removed and volumes deleted. Run ".\scripts\manage.ps1 up" for a fresh start.' -ForegroundColor Green
    }

    default { Get-Help $PSCommandPath -Examples | Out-String | Write-Host }
}
