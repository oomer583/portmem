# PortMem on a Windows home server that already runs an MCP server behind ngrok.
# Run in PowerShell as Administrator:  powershell -ExecutionPolicy Bypass -File C:\portmem\scripts\windows\install-portmem.ps1
#
# What it does, in order, and it stops at the first problem:
#   1. Saves your token to C:\portmem-data\token.txt (outside the repo).
#   2. Creates a scheduled task "PortMem" with the same triggers and user as your existing MCP task.
#   3. Starts PortMem and checks that it answers AND forwards to the existing server.
#   4. Only then backs up ngrok.yml and points the tunnel at PortMem, then restarts ngrok.
# Undo everything:  powershell -ExecutionPolicy Bypass -File C:\portmem\scripts\windows\uninstall-portmem.ps1

param(
  [string]$ExistingTask = 'MCP Video',
  [int]$ExistingPort = 3333,
  [int]$Port = 8787,
  [string]$NgrokConfig = "$env:LOCALAPPDATA\ngrok\ngrok.yml"
)
$ErrorActionPreference = 'Stop'
$Repo = Split-Path (Split-Path $PSScriptRoot)
$Data = 'C:\portmem-data'

function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Fail($t) { Write-Host "STOPPED: $t" -ForegroundColor Red; Write-Host 'Nothing about ngrok or your existing server was changed.' -ForegroundColor Yellow; exit 1 }
function Status($url) {
  try { (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5).StatusCode }
  catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 } }
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Fail 'Open PowerShell with "Run as administrator" and run this again.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail 'node was not found.' }
if (-not (Test-Path $NgrokConfig)) { Fail "ngrok config not found at $NgrokConfig" }
$existing = Get-ScheduledTask -TaskName $ExistingTask -ErrorAction SilentlyContinue
if (-not $existing) { Fail "Scheduled task '$ExistingTask' not found." }
if ((Status "http://127.0.0.1:$ExistingPort/") -eq 0) { Fail "The existing server on port $ExistingPort is not answering right now." }

Step 'Token'
New-Item -ItemType Directory -Force -Path $Data | Out-Null
$tokenFile = Join-Path $Data 'token.txt'
if (Test-Path $tokenFile) { Write-Host 'Using the token already saved in token.txt' }
else {
  $token = (Read-Host 'Paste your PortMem token').Trim()
  if ($token.Length -lt 24) { Fail 'The token must be at least 24 characters.' }
  Set-Content -Path $tokenFile -Value $token -NoNewline -Encoding ascii
}

Step 'Scheduled task'
$start = Join-Path $Data 'start.ps1'
@"
`$env:PORTMEM_TOKEN = (Get-Content '$tokenFile' -Raw).Trim()
node '$Repo\bin\portmem.js' serve-http '$Data\pack.json' --port $Port --forward http://127.0.0.1:$ExistingPort *>> '$Data\portmem.log'
"@ | Set-Content -Path $start -Encoding utf8
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-WindowStyle Hidden -NoProfile -ExecutionPolicy Bypass -File `"$start`""
$settings = $existing.Settings
$settings.ExecutionTimeLimit = 'PT0S'
try {
  Register-ScheduledTask -TaskName 'PortMem' -Action $action -Trigger $existing.Triggers -Principal $existing.Principal -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName 'PortMem'
} catch { Fail ("Could not create the scheduled task: " + $_.Exception.Message) }
Write-Host 'Task "PortMem" created with the same triggers and user as' $ExistingTask

Step 'Checking PortMem'
$ok = $false
foreach ($i in 1..15) { Start-Sleep 1; if ((Status "http://127.0.0.1:$Port/portmem/health") -eq 200) { $ok = $true; break } }
if (-not $ok) { Fail "PortMem did not start. See $Data\portmem.log. Undo with uninstall-portmem.ps1" }
Write-Host 'PortMem answers.'
$direct = Status "http://127.0.0.1:$ExistingPort/"
$through = Status "http://127.0.0.1:$Port/"
if ($direct -ne $through) { Fail "Forwarding check failed (direct $direct, through PortMem $through). Undo with uninstall-portmem.ps1" }
Write-Host "Forwarding works (both answer $direct)."

Step 'Pointing ngrok at PortMem'
$yml = Get-Content $NgrokConfig -Raw
if ($yml -notmatch "addr:\s*$ExistingPort\b") { Fail "Could not find 'addr: $ExistingPort' in ngrok.yml" }
$backup = "$NgrokConfig.before-portmem"
if (-not (Test-Path $backup)) { Copy-Item $NgrokConfig $backup }
[IO.File]::WriteAllText($NgrokConfig, ($yml -replace "addr:\s*$ExistingPort\b", "addr: $Port"), (New-Object Text.UTF8Encoding $false))  # no BOM
Restart-Service ngrok
Start-Sleep 5
if ((Get-Service ngrok).Status -ne 'Running') {
  Copy-Item $backup $NgrokConfig -Force; Restart-Service ngrok
  Fail 'ngrok did not come back, so the old ngrok.yml was restored.'
}
$domain = ([regex]::Match($yml, 'domain:\s*(\S+)')).Groups[1].Value
Write-Host "`nDONE." -ForegroundColor Green
Write-Host "Your existing server: same address as before."
Write-Host "PortMem:  https://$domain/portmem/mcp/<token>   (token is in $tokenFile)"
Write-Host "Backup of the old ngrok.yml: $backup"
