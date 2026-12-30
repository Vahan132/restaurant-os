<#
  HUB-NATIVE - control the Restaurant OS hub (Windows, no Docker).

    hub status      is it running, which version, where to open it
    hub start       start the hub
    hub stop        stop the hub (the database keeps running)
    hub restart     stop + start
    hub update      update now (the hub also updates by itself)
    hub logs        open the log folder
    hub uninstall   remove the hub's task, database service and firewall rules
                    (your data folder is kept)

  Run it through hub.cmd (double-click, or `hub status` in a terminal). It asks
  for administrator rights by itself. Keep this file plain ASCII.
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)][string]$Command = 'status',
  [string]$Root = $PSScriptRoot,
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$TaskName = 'RestaurantOS Hub'
$ServiceName = 'RestaurantOSPostgres'

function Test-IsElevated {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltinRole]::Administrator)
}

if (-not (Test-IsElevated)) {
  # The hub folder is readable by administrators only (it holds the hub's secrets).
  try {
    Start-Process powershell.exe -Verb RunAs -ArgumentList @(
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", $Command, '-Root', "`"$Root`"")
  } catch {
    Write-Host 'Administrator rights are needed to manage the hub.' -ForegroundColor Yellow
  }
  return
}

function Get-Setting {
  param([string]$Key, [string]$Default)
  $file = Join-Path $Root '.env.edge'
  if (Test-Path $file) {
    foreach ($line in Get-Content $file) {
      if ($line -match "^\s*$([regex]::Escape($Key))\s*=(.*)$") {
        $value = $Matches[1].Trim()
        if ($value) { return $value }
      }
    }
  }
  return $Default
}

function Read-FirstLine {
  param([string]$Name)
  $path = Join-Path $Root $Name
  if (-not (Test-Path $path)) { return '' }
  $line = Get-Content -Path $path -TotalCount 1
  if ($null -eq $line) { return '' }
  return ([string]$line).Trim().TrimStart([char]0xFEFF)
}

function Test-Health {
  param([int]$Port)
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/health" -UseBasicParsing -TimeoutSec 5
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

function Stop-HubProcesses {
  # The task is ended first; anything it left behind (node, the launcher) is
  # stopped by path so nothing outside the hub folder is ever touched.
  try { Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue } catch { }
  $rootPrefix = (Join-Path $Root 'runtime') + '\'
  $procs = Get-CimInstance Win32_Process | Where-Object {
    ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase) -and
      $_.Name -eq 'node.exe') -or
    ($_.Name -eq 'powershell.exe' -and $_.CommandLine -and $_.CommandLine -like "*$Root\hub-run.ps1*")
  }
  foreach ($p in $procs) {
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch { }
  }
}

function Start-Hub {
  $service = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
  if ($service -and $service.Status -ne 'Running') { Start-Service -Name $ServiceName }
  Start-ScheduledTask -TaskName $TaskName
}

function Show-Status {
  $port = [int](Get-Setting 'PORT' '3001')
  $httpPort = [int](Get-Setting 'HTTP_PORT' '80')
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  $service = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
  $taskState = 'not installed'
  if ($task) { $taskState = [string]$task.State }
  $serviceState = 'not installed'
  if ($service) { $serviceState = [string]$service.Status }

  Write-Host 'Restaurant OS hub' -ForegroundColor Cyan
  Write-Host "  folder    : $Root"
  Write-Host "  version   : $(Read-FirstLine 'current-release.txt')"
  Write-Host "  hub task  : $taskState"
  Write-Host "  database  : $serviceState"
  if (Test-Health -Port $port) {
    Write-Host '  health    : OK' -ForegroundColor Green
  } else {
    Write-Host '  health    : NOT ANSWERING (see the logs folder)' -ForegroundColor Yellow
  }
  $suffix = ''
  if ($httpPort -ne 80) { $suffix = ":$httpPort" }
  $lan = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } |
    Select-Object -First 1 -ExpandProperty IPAddress
  Write-Host "  this PC   : http://localhost$suffix/pos   (setup: http://localhost:$port/setup)"
  if ($lan) { Write-Host "  on the LAN: http://$lan$suffix/pos  |  /kitchen  |  /admin" }
  $status = Join-Path $Root 'data\edge\update-status.json'
  if (Test-Path $status) { Write-Host "  last update check: $((Get-Content $status -Raw).Trim())" }
}

switch ($Command.ToLowerInvariant()) {
  'status' { Show-Status }
  'start' { Start-Hub; Write-Host 'Hub started.' }
  'stop' { Stop-HubProcesses; Write-Host 'Hub stopped.' }
  'restart' { Stop-HubProcesses; Start-Sleep -Seconds 2; Start-Hub; Write-Host 'Hub restarted.' }
  'update' {
    $dir = Join-Path $Root 'data\edge'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $dir 'update-request'), (Get-Date).ToUniversalTime().ToString('o'))
    Write-Host 'Update requested. The hub checks within a minute and restarts itself if there is a newer version.'
    Write-Host 'Run "hub status" afterwards to see the result.'
  }
  'logs' { Start-Process explorer.exe (Join-Path $Root 'logs') }
  'uninstall' {
    Write-Host 'Removing the hub (the data folder is kept)...'
    Stop-HubProcesses
    try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue } catch { }
    if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
      try { Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue } catch { }
      & sc.exe delete $ServiceName | Out-Null
    }
    Get-NetFirewallRule -DisplayName 'RestaurantOS Hub *' -ErrorAction SilentlyContinue |
      Remove-NetFirewallRule -ErrorAction SilentlyContinue
    Write-Host 'Done. Nothing was deleted from disk.'
    Write-Host "Your data (database, pairing, settings) is still in $Root."
    Write-Host 'Delete that folder by hand only if you no longer need it.'
  }
  default {
    Write-Host "Unknown command '$Command'. Use: status, start, stop, restart, update, logs, uninstall."
  }
}

if (-not $NoPause) {
  Write-Host ''
  Read-Host 'Press Enter to close' | Out-Null
}
