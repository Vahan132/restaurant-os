<#
  HUB-NATIVE - end-to-end smoke test of the Windows hub bundle.

  Installs a freshly built bundle on THIS machine with the real installer, checks
  that every piece answers, exercises the launcher's rollback, then uninstalls.
  CI runs it on a throw-away Windows runner before a bundle is published; it
  needs an elevated PowerShell. Do not run it on a PC that has a real hub.

    .\smoke-test.ps1 -BundleDir C:\path\to\out\hub-windows

  Keep this file plain ASCII (Windows PowerShell 5.1).
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$BundleDir,
  [string]$InstallDir = 'C:\RestaurantOSSmoke',
  [int]$Port = 3901,
  [int]$HttpPort = 8980,
  [int]$PgPort = 54399
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$ProgressPreference = 'SilentlyContinue'
$failures = New-Object 'System.Collections.Generic.List[string]'

function Assert-That {
  param([bool]$Condition, [string]$What)
  if ($Condition) { Write-Host "  ok    $What" -ForegroundColor Green }
  else { Write-Host "  FAIL  $What" -ForegroundColor Red; $failures.Add($What) }
}

function Get-Page {
  param([string]$Url)
  try {
    $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 5
    return [pscustomobject]@{ Status = [int]$r.StatusCode; Body = [string]$r.Content }
  } catch {
    $status = 0
    if ($_.Exception.PSObject.Properties['Response'] -and $_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    return [pscustomobject]@{ Status = $status; Body = [string]$_.Exception.Message }
  }
}

function Show-Logs {
  $logs = Join-Path $InstallDir 'logs'
  if (-not (Test-Path $logs)) { return }
  foreach ($file in Get-ChildItem -Path $logs -Filter '*.log') {
    Write-Host "----- $($file.Name) (last 60 lines) -----" -ForegroundColor Yellow
    Get-Content -Path $file.FullName -Tail 60 | Write-Host
  }
}

$installer = Join-Path $PSScriptRoot '..\windows\install-hub-native.ps1'

try {
  Write-Host '== install ==' -ForegroundColor Cyan
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer -InstallDir $InstallDir -BundleDir $BundleDir `
    -Port $Port -HttpPort $HttpPort -PgPort $PgPort -NoPause -KeepPowerSettings
  Assert-That ($LASTEXITCODE -eq 0) "installer finished with exit code 0 (got $LASTEXITCODE)"

  Write-Host '== the hub answers ==' -ForegroundColor Cyan
  $health = Get-Page "http://127.0.0.1:$Port/health"
  Assert-That ($health.Status -eq 200 -and $health.Body -match '"status"\s*:\s*"ok"') 'API /health'
  $viaProxy = Get-Page "http://127.0.0.1:$HttpPort/api/health"
  Assert-That ($viaProxy.Status -eq 200) 'API through the LAN proxy (/api/health)'
  $info = Get-Page "http://127.0.0.1:$HttpPort/api/edge/info"
  Assert-That ($info.Status -eq 200 -and $info.Body -match 'EDGE') 'the API runs in EDGE mode (/api/edge/info)'
  $setup = Get-Page "http://127.0.0.1:$HttpPort/setup"
  Assert-That ($setup.Status -eq 200) 'setup page (unpaired hub)'
  foreach ($app in 'pos', 'kitchen', 'admin') {
    # A freshly started Next app can take a moment to answer its first request.
    $page = $null
    for ($i = 0; $i -lt 12; $i++) {
      $page = Get-Page "http://127.0.0.1:$HttpPort/$app"
      if ($page.Status -eq 200) { break }
      Start-Sleep -Seconds 5
    }
    Assert-That ($page.Status -eq 200 -and $page.Body -match "/$app/_next/static/") "/$app loads with its assets"
    if ($page.Body -match "(/$app/_next/static/[^`"']+\.js)") {
      Assert-That ((Get-Page "http://127.0.0.1:$HttpPort$($Matches[1])").Status -eq 200) "/$app static asset is served"
    }
  }

  Write-Host '== installed the way it should be ==' -ForegroundColor Cyan
  $task = Get-ScheduledTask -TaskName 'RestaurantOS Hub' -ErrorAction SilentlyContinue
  Assert-That ($null -ne $task -and [string]$task.State -eq 'Running') 'boot task is registered and running'
  Assert-That ($null -ne $task -and @($task.Triggers).Count -eq 2) 'boot task has its boot trigger and its 5-minute watchdog'
  $service = Get-Service -Name 'RestaurantOSPostgres' -ErrorAction SilentlyContinue
  Assert-That ($null -ne $service -and $service.Status -eq 'Running' -and $service.StartType -eq 'Automatic') 'database service runs and starts with Windows'
  $envText = Get-Content -Path (Join-Path $InstallDir '.env.edge') -Raw
  Assert-That ($envText -notmatch 'change-me-edge') 'placeholder secrets were replaced'
  Assert-That (Test-Path (Join-Path $InstallDir 'hub.cmd')) 'control script is in place'

  Write-Host '== re-running the installer keeps everything ==' -ForegroundColor Cyan
  $before = Get-Content -Path (Join-Path $InstallDir '.env.edge') -Raw
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer -InstallDir $InstallDir -BundleDir $BundleDir `
    -Port $Port -HttpPort $HttpPort -PgPort $PgPort -NoPause -KeepPowerSettings
  Assert-That ($LASTEXITCODE -eq 0) 'second run finished with exit code 0'
  Assert-That ((Get-Content -Path (Join-Path $InstallDir '.env.edge') -Raw) -eq $before) 'settings and secrets are unchanged'

  Write-Host '== a broken update is rolled back by the launcher ==' -ForegroundColor Cyan
  $node = Get-ChildItem -Path (Join-Path $InstallDir 'runtime') -Recurse -Filter node.exe | Select-Object -First 1
  $runtimeId = $node.Directory.Parent.Name
  $rb = Join-Path $env:TEMP ("hub-rollback-" + [guid]::NewGuid().ToString('N'))
  foreach ($rel in 'good', 'bad') { New-Item -ItemType Directory -Force -Path (Join-Path $rb "releases\$rel\hub") | Out-Null }
  New-Item -ItemType Directory -Force -Path (Join-Path $rb "runtime\$runtimeId\node") | Out-Null
  Copy-Item -Path $node.FullName -Destination (Join-Path $rb "runtime\$runtimeId\node")
  [IO.File]::WriteAllText((Join-Path $rb 'releases\bad\hub\supervisor.cjs'), 'process.exit(1);')
  [IO.File]::WriteAllText((Join-Path $rb 'releases\good\hub\supervisor.cjs'),
    "require('fs').writeFileSync(require('path').join(process.env.HUB_ROOT, 'good-ran.txt'), 'yes');")
  [IO.File]::WriteAllText((Join-Path $rb 'current-release.txt'), "bad`n")
  [IO.File]::WriteAllText((Join-Path $rb 'current-runtime.txt'), "$runtimeId`n")
  [IO.File]::WriteAllText((Join-Path $rb 'previous-release.txt'), "good`n")
  [IO.File]::WriteAllText((Join-Path $rb 'previous-runtime.txt'), "$runtimeId`n")
  [IO.File]::WriteAllText((Join-Path $rb 'pending-update.json'), '{"release":"bad","trigger":"manual","attempts":0}')
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $InstallDir 'hub-run.ps1') -Root $rb -MaxRounds 3
  Assert-That ((Get-Content (Join-Path $rb 'current-release.txt') -TotalCount 1).Trim() -eq 'good') 'launcher switched back to the previous release'
  Assert-That (-not (Test-Path (Join-Path $rb 'pending-update.json'))) 'the pending-update mark was cleared'
  Assert-That (Test-Path (Join-Path $rb 'good-ran.txt')) 'the previous release was started again'
  $statusFile = Join-Path $rb 'data\edge\update-status.json'
  Assert-That ((Test-Path $statusFile) -and ((Get-Content $statusFile -Raw) -match '"result":"up-failed"')) 'the failed update was recorded'
  Remove-Item -Path $rb -Recurse -Force -ErrorAction SilentlyContinue

  Write-Host '== stop / start ==' -ForegroundColor Cyan
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $InstallDir 'hub.ps1') restart -NoPause
  $back = $false
  for ($i = 0; $i -lt 36; $i++) {
    Start-Sleep -Seconds 5
    if ((Get-Page "http://127.0.0.1:$Port/health").Status -eq 200) { $back = $true; break }
  }
  Assert-That $back 'the hub answers again after "hub restart"'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $InstallDir 'hub.ps1') status -NoPause
} catch {
  $failures.Add("unexpected error: $($_.Exception.Message)")
  Write-Host $_ -ForegroundColor Red
} finally {
  if ($failures.Count -gt 0) { Show-Logs }
  Write-Host '== uninstall ==' -ForegroundColor Cyan
  $control = Join-Path $InstallDir 'hub.ps1'
  if (Test-Path $control) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $control uninstall -NoPause
    Assert-That ($null -eq (Get-ScheduledTask -TaskName 'RestaurantOS Hub' -ErrorAction SilentlyContinue)) 'boot task removed'
    Assert-That ($null -eq (Get-Service -Name 'RestaurantOSPostgres' -ErrorAction SilentlyContinue)) 'database service removed'
  }
}

Write-Host ''
if ($failures.Count -gt 0) {
  Write-Host "$($failures.Count) check(s) failed:" -ForegroundColor Red
  $failures | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  exit 1
}
Write-Host 'All checks passed.' -ForegroundColor Green
exit 0
