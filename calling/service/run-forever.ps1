# Keeps one Mohalla laptop service running: restarts it a few seconds after it exits or crashes.
# Usage: run-forever.ps1 -Name gateway|tunnel|worker
# Started hidden by the scheduled tasks that install-services.ps1 creates. Logs: calling\logs\<name>.log
param([Parameter(Mandatory = $true)][ValidateSet("gateway", "tunnel", "worker")][string]$Name)

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$logDir = Join-Path $root "calling\logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "$Name.log"

switch ($Name) {
    "gateway" {
        $exe = "C:\Program Files\nodejs\node.exe"
        $argList = @("--disable-warning=ExperimentalWarning", "--env-file=.env", "dist/index.js")
        $cwd = Join-Path $root "calling\openline\server"
    }
    "tunnel" {
        $exe = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
        $argList = @("tunnel", "--no-autoupdate", "--config", "$env:USERPROFILE\.cloudflared\mohalla-gateway.yml",
                     "run", "mohalla-gateway")
        $cwd = $root
    }
    "worker" {
        $exe = Join-Path $root "backend\.venv\Scripts\python.exe"
        $argList = @("-m", "app.calling")
        $cwd = Join-Path $root "backend"
    }
}

while ($true) {
    # keep the log from growing forever: start fresh once it passes 20 MB
    if ((Test-Path $log) -and ((Get-Item $log).Length -gt 20MB)) { Move-Item -Force $log "$log.old" }
    Add-Content -Path $log -Value "`n==== $(Get-Date -Format s) starting $Name ===="
    $p = Start-Process -FilePath $exe -ArgumentList $argList -WorkingDirectory $cwd -NoNewWindow -PassThru `
        -RedirectStandardOutput "$log.out" -RedirectStandardError "$log.err"
    $p.WaitForExit()
    foreach ($f in "$log.out", "$log.err") { if (Test-Path $f) { Get-Content $f | Add-Content -Path $log; Remove-Item $f } }
    Add-Content -Path $log -Value "==== $(Get-Date -Format s) $Name exited (code $($p.ExitCode)); restarting in 5 s ===="
    Start-Sleep -Seconds 5
}
