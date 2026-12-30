<#
  HUB-NATIVE - launcher for the Restaurant OS hub (Windows, no Docker).

  The "RestaurantOS Hub" scheduled task runs this at boot. It starts the hub
  supervisor for the CURRENT release and starts it again whenever it exits:
    * after an update the supervisor exits on purpose - the next round picks up
      the new release named in current-release.txt,
    * an update that never becomes healthy is ROLLED BACK here: the supervisor
      marks a fresh update in pending-update.json and removes the mark once the
      hub answers. If the mark is still there after two starts, this script
      switches back to the previous release.

  This copy lives at the hub root and is refreshed from the running release
  (releases\<id>\hub\root). Keep this file plain ASCII (Windows PowerShell 5.1).
#>
[CmdletBinding()]
param(
  [string]$Root = $PSScriptRoot,
  [int]$MaxRounds = 0   # 0 = run forever; a number is only used by tests
)

$ErrorActionPreference = 'Continue'
Set-Location $Root

$logDir = Join-Path $Root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'launcher.log'

function Write-Log {
  param([string]$Message)
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  try {
    if ((Test-Path $logFile) -and ((Get-Item $logFile).Length -gt 1MB)) {
      Move-Item -Path $logFile -Destination "$logFile.1" -Force
    }
    Add-Content -Path $logFile -Value $line -Encoding ASCII
  } catch { }
}

function Read-FirstLine {
  param([string]$Name)
  $path = Join-Path $Root $Name
  if (-not (Test-Path $path)) { return '' }
  $line = Get-Content -Path $path -TotalCount 1
  if ($null -eq $line) { return '' }
  return ([string]$line).Trim().TrimStart([char]0xFEFF)
}

function Write-TextFile {
  # UTF-8 WITHOUT a byte-order mark (Set-Content -Encoding UTF8 would add one).
  param([string]$Path, [string]$Text)
  [System.IO.File]::WriteAllText($Path, $Text)
}

function Invoke-RollbackIfNeeded {
  $pendingFile = Join-Path $Root 'pending-update.json'
  if (-not (Test-Path $pendingFile)) { return }

  $attempts = 99
  $trigger = 'auto'
  try {
    $pending = Get-Content -Path $pendingFile -Raw | ConvertFrom-Json
    $attempts = [int]$pending.attempts
    if ($pending.trigger) { $trigger = [string]$pending.trigger }
  } catch { }

  if ($attempts -lt 2) {
    $next = '{{"release":"{0}","trigger":"{1}","attempts":{2}}}' -f (Read-FirstLine 'current-release.txt'), $trigger, ($attempts + 1)
    Write-TextFile -Path $pendingFile -Text $next
    return
  }

  $prevRelease = Read-FirstLine 'previous-release.txt'
  $prevRuntime = Read-FirstLine 'previous-runtime.txt'
  $failed = Read-FirstLine 'current-release.txt'
  if ($prevRelease -and $prevRuntime -and
      (Test-Path (Join-Path $Root "releases\$prevRelease\hub\supervisor.cjs")) -and
      (Test-Path (Join-Path $Root "runtime\$prevRuntime\node\node.exe"))) {
    Write-Log "release $failed did not become healthy - rolling back to $prevRelease"
    Write-TextFile -Path (Join-Path $Root 'current-release.txt') -Text "$prevRelease`n"
    Write-TextFile -Path (Join-Path $Root 'current-runtime.txt') -Text "$prevRuntime`n"
    $statusDir = Join-Path $Root 'data\edge'
    New-Item -ItemType Directory -Force -Path $statusDir | Out-Null
    $status = '{{"at":"{0}","trigger":"{1}","result":"up-failed","version":"{2}"}}' -f (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'), $trigger, $failed
    Write-TextFile -Path (Join-Path $statusDir 'update-status.json') -Text "$status`n"
  } else {
    Write-Log "release $failed did not become healthy and there is no earlier release to return to"
  }
  Remove-Item -Path $pendingFile -Force -ErrorAction SilentlyContinue
}

function Stop-StrayProcesses {
  # Windows does not stop a program's children when the program dies. If the
  # supervisor was killed, its apps would keep the ports and the next start would
  # fail - so clear out any node.exe that runs from THIS hub's runtime folder.
  $prefix = (Join-Path $Root 'runtime') + '\'
  Get-Process -Name node -ErrorAction SilentlyContinue | Where-Object {
    $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
  } | ForEach-Object {
    Write-Log "stopping a leftover hub process (pid $($_.Id))"
    try { Stop-Process -Id $_.Id -Force -ErrorAction Stop } catch { }
  }
}

Write-Log "launcher started (root $Root)"
$round = 0
while ($true) {
  $round++
  Stop-StrayProcesses
  Invoke-RollbackIfNeeded

  $release = Read-FirstLine 'current-release.txt'
  $runtime = Read-FirstLine 'current-runtime.txt'
  $node = Join-Path $Root "runtime\$runtime\node\node.exe"
  $supervisor = Join-Path $Root "releases\$release\hub\supervisor.cjs"

  $started = Get-Date
  if ($release -and $runtime -and (Test-Path $node) -and (Test-Path $supervisor)) {
    Write-Log "starting release $release (runtime $runtime)"
    $env:HUB_ROOT = $Root
    & $node $supervisor *> $null
    Write-Log "supervisor exited with code $LASTEXITCODE"
  } else {
    Write-Log "cannot start: release '$release' / runtime '$runtime' is missing on disk"
  }

  if ($MaxRounds -gt 0 -and $round -ge $MaxRounds) { break }
  # A quick exit means something is wrong - do not spin.
  if (((Get-Date) - $started).TotalSeconds -lt 20) { Start-Sleep -Seconds 15 } else { Start-Sleep -Seconds 3 }
}
