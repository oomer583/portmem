# Puts everything back the way it was before install-portmem.ps1.
# Run in PowerShell as Administrator:  powershell -ExecutionPolicy Bypass -File C:\portmem\scripts\windows\uninstall-portmem.ps1
# Your memory file C:\portmem-data\pack.json is kept; delete C:\portmem-data yourself if you want it gone.

param([string]$NgrokConfig = "$env:LOCALAPPDATA\ngrok\ngrok.yml")
$backup = "$NgrokConfig.before-portmem"

if (Test-Path $backup) {
  Copy-Item $backup $NgrokConfig -Force
  Restart-Service ngrok
  Remove-Item $backup
  Write-Host 'ngrok.yml restored and ngrok restarted.'
} else { Write-Host 'No ngrok backup found; ngrok.yml was never changed.' }

if (Get-ScheduledTask -TaskName 'PortMem' -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName 'PortMem' -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName 'PortMem' -Confirm:$false
  Write-Host 'Scheduled task PortMem removed.'
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'portmem\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host 'Stopped PortMem process' $_.ProcessId }
Write-Host 'Done. Your existing server is reachable at its old address again.' -ForegroundColor Green
