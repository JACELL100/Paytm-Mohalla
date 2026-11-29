# Registers the three Mohalla laptop services as Windows scheduled tasks for the current user:
#   "Mohalla Gateway", "Mohalla Tunnel", "Mohalla Worker"
# They start at logon, run hidden, restart if they crash (run-forever.ps1) and have no time limit.
# Also keeps the laptop awake while plugged in. Usage (PowerShell):  .\calling\service\install-services.ps1
# Remove everything later with:  .\calling\service\uninstall-services.ps1

$ErrorActionPreference = "Stop"
$runner = Join-Path $PSScriptRoot "run-forever.ps1"
$user = "$env:USERDOMAIN\$env:USERNAME"

foreach ($name in "gateway", "tunnel", "worker") {
    $task = "Mohalla " + (Get-Culture).TextInfo.ToTitleCase($name)
    $action = New-ScheduledTaskAction -Execute "powershell.exe" `
        -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`" -Name $name"
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
        -MultipleInstances IgnoreNew -StartWhenAvailable
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings `
        -Principal $principal -Force | Out-Null
    Start-ScheduledTask -TaskName $task
    Write-Host "registered and started: $task"
    if ($name -eq "gateway") { Start-Sleep -Seconds 4 }  # gateway first, then the tunnel and worker
}

# keep the laptop awake while plugged in (screen may still turn off)
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
Write-Host "laptop will not sleep while plugged in"
