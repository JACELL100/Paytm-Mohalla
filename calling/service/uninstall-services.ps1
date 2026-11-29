# Stops and removes the Mohalla scheduled tasks and their processes, and restores normal sleep settings.
# Usage (PowerShell):  .\calling\service\uninstall-services.ps1

foreach ($task in "Mohalla Gateway", "Mohalla Tunnel", "Mohalla Worker") {
    if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $task -Confirm:$false
        Write-Host "removed: $task"
    }
}
# the runner loops start these; stop them too
Get-CimInstance Win32_Process | Where-Object {
    $_.CommandLine -match "run-forever\.ps1" -or $_.CommandLine -match "mohalla-gateway" -or
    $_.CommandLine -match "app\.calling" -or ($_.Name -eq "node.exe" -and $_.CommandLine -match "dist/index\.js")
} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

powercfg /change standby-timeout-ac 30
powercfg /change hibernate-timeout-ac 180
Write-Host "Mohalla services removed; sleep settings restored (30 min)"
