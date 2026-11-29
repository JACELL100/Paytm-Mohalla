# Starts the three pieces that run on the venue laptop, each in its own window:
#   1. OpenLine gateway (phone line)          http://127.0.0.1:8787
#   2. Cloudflare tunnel                       call.jacell.tech + agent.jacell.tech
#   3. Mohalla call worker (voice agent)       ws://127.0.0.1:9100  (/agent phone, /web in-app)
# Usage (PowerShell, from the repo root):   .\calling\start-all.ps1
# Stop: close the three windows (or Ctrl+C in each).

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$cloudflared = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
$tunnelConfig = "$env:USERPROFILE\.cloudflared\mohalla-gateway.yml"

function Test-Port($port) {
    return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

if (Test-Port 8787) { Write-Host "Gateway already running on 8787" } else {
    Start-Process powershell -ArgumentList "-NoExit", "-Command",
        "cd '$root\calling\openline\server'; node --disable-warning=ExperimentalWarning --env-file=.env dist/index.js" `
        -WindowStyle Normal
    Write-Host "Started gateway"
}

if (Get-Process cloudflared -ErrorAction SilentlyContinue) { Write-Host "Tunnel already running" } else {
    Start-Process powershell -ArgumentList "-NoExit", "-Command",
        "& '$cloudflared' tunnel --no-autoupdate --config '$tunnelConfig' run mohalla-gateway" -WindowStyle Normal
    Write-Host "Started tunnel"
}

Start-Sleep -Seconds 3
if (Test-Port 9100) { Write-Host "Call worker already running on 9100" } else {
    Start-Process powershell -ArgumentList "-NoExit", "-Command",
        "cd '$root\backend'; .\.venv\Scripts\python -m app.calling" -WindowStyle Normal
    Write-Host "Started call worker"
}

Write-Host ""
Write-Host "Check in ~20 s:"
Write-Host "  Phone app shows 'Connected', and the Ops screen pill says 'Phone line online'."
Write-Host "  API: https://paytm-mohalla-api.onrender.com/health  (wake Render a few minutes before the slot)"
