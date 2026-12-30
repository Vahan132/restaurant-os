<#
  HUB-NATIVE - build the Windows hub bundle (the no-Docker hub).

  Runs on Windows (CI: windows-latest; or a developer PC) with Node 20 and pnpm on
  PATH. It never touches the working tree: sources are copied to a
  work folder and built there.

  Output (in -OutDir):
    hub-app-win-x64-<bundle>.zip       api + admin + pos + kds + the hub scripts
    hub-runtime-win-x64-<id>.zip       node.exe + PostgreSQL + VC++ runtime installer
    hub-windows.json                   the list both the installer and the updater read

  The app zip unpacks to  releases\<bundle>\  and the runtime zip to
  runtime\<id>\  on the hub (see hub\supervisor.cjs for the layout).

    .\build-bundle.ps1                          # full build
    .\build-bundle.ps1 -SkipRuntime             # app only (runtime zip already published)

  Keep this file plain ASCII (Windows PowerShell 5.1).
#>
[CmdletBinding()]
param(
  [string]$OutDir = '',
  [string]$Bundle = '',              # release id; default: short git sha
  [string]$ApiBuild = '',            # APP_BUILD the API reports; default: last commit that touched api/
  [string]$PgVersion = '16.13-1',    # EnterpriseDB "binaries" zip version
  [string]$NodeVersion = '',         # default: the Node that runs this build (so native modules match)
  [switch]$SkipRuntime
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
Set-StrictMode -Version Latest
$ProgressPreference = 'SilentlyContinue'

# Bump when the layout of the runtime zip changes, so hubs fetch a fresh one.
$RuntimeLayout = 'r1'
# Windows' own tar (bsdtar reads and writes zip). Not Git's GNU tar, which cannot.
$SystemTar = Join-Path $env:SystemRoot 'System32\tar.exe'
# Local env files of a developer PC must never be baked into (or shipped with) a bundle.
$EnvFiles = @('.env', '.env.*')

function Use-HoistedModules {
  # Flat node_modules (real folders, no symlinks): zips cleanly and keeps paths short.
  param([string]$ProjectDir)
  Add-Content -Path (Join-Path $ProjectDir '.npmrc') -Value "`nnode-linker=hoisted" -Encoding ASCII
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $OutDir) { $OutDir = Join-Path $repo 'out\hub-windows' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
$work = Join-Path $OutDir 'w'

function Invoke-Checked {
  # Run a native command; fail the build on a non-zero exit code. stderr is not
  # allowed to throw by itself (pnpm/next print progress there).
  param([string]$What, [scriptblock]$Script)
  Write-Host "==> $What" -ForegroundColor Cyan
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Script
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" }
  } finally { $ErrorActionPreference = $prev }
}

function Copy-Tree {
  # robocopy: fast, long-path safe. Exit codes below 8 mean success.
  param([string]$From, [string]$To, [string[]]$ExcludeDirs = @(), [string[]]$ExcludeFiles = @())
  $roboArgs = @($From, $To, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:2')
  if ($ExcludeDirs.Count -gt 0) { $roboArgs += '/XD'; $roboArgs += $ExcludeDirs }
  if ($ExcludeFiles.Count -gt 0) { $roboArgs += '/XF'; $roboArgs += $ExcludeFiles }
  & robocopy.exe @roboArgs | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy $From -> $To failed (code $LASTEXITCODE)" }
  $global:LASTEXITCODE = 0
}

function New-Zip {
  # Zip the CONTENTS of a folder. 7-Zip when available (CI runners have it),
  # else Windows' own tar.exe, which also writes zip files.
  param([string]$Folder, [string]$ZipPath)
  Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue
  $sevenZip = Get-Command 7z.exe -ErrorAction SilentlyContinue
  Push-Location $Folder
  try {
    if ($sevenZip) {
      Invoke-Checked "zip $(Split-Path $ZipPath -Leaf)" { & 7z.exe a -tzip -mx=7 -mmt=on -bso0 -bsp0 $ZipPath '.\*' }
    } else {
      Invoke-Checked "zip $(Split-Path $ZipPath -Leaf)" { & $SystemTar -a -c -f $ZipPath * }
    }
  } finally { Pop-Location }
}

function Get-Sha256 { param([string]$Path) (Get-FileHash -Path $Path -Algorithm SHA256).Hash.ToLowerInvariant() }

# ---- ids -----------------------------------------------------------------------
Push-Location $repo
try {
  if (-not $Bundle) { $Bundle = (& git rev-parse HEAD).Trim().Substring(0, 7) }
  if (-not $ApiBuild) {
    # The cloud API image is only rebuilt when api/ (or the deploy workflow)
    # changes, and stamps that commit as APP_BUILD. Report the same value so the
    # dashboard's "update available" (hub version != cloud version) stays right.
    $last = (& git log -1 --format=%H -- api .github/workflows/deploy-web.yml)
    if ($last) { $ApiBuild = ([string]$last).Trim().Substring(0, 7) } else { $ApiBuild = $Bundle }
  }
} finally { Pop-Location }
if (-not $NodeVersion) { $NodeVersion = (& node -v).Trim().TrimStart('v') }
$runtimeId = "node$NodeVersion-pg$PgVersion-$RuntimeLayout"
Write-Host "bundle $Bundle | api build $ApiBuild | runtime $runtimeId"

Remove-Item -Path $work -Recurse -Force -ErrorAction SilentlyContinue
$src = Join-Path $work 'src'
$stage = Join-Path $work 'app'
New-Item -ItemType Directory -Force -Path $src, $stage | Out-Null

$env:CI = 'true'
$env:NEXT_TELEMETRY_DISABLED = '1'

# ---- api -----------------------------------------------------------------------
$apiSrc = Join-Path $src 'api'
Copy-Tree -From (Join-Path $repo 'api') -To $apiSrc -ExcludeDirs @('node_modules', 'dist', 'windows-native', '.git') -ExcludeFiles $EnvFiles
Use-HoistedModules $apiSrc
Push-Location $apiSrc
try {
  Invoke-Checked 'api: install' { & pnpm install --frozen-lockfile }
  Invoke-Checked 'api: prisma generate' { & pnpm prisma:generate }
  Invoke-Checked 'api: build' { & pnpm build }
  if (-not (Test-Path 'dist\main.js')) { throw "api build did not emit dist\main.js" }
  $prismaVersion = (Get-Content 'node_modules\@prisma\client\package.json' -Raw | ConvertFrom-Json).version
  Invoke-Checked 'api: drop dev dependencies' { & pnpm prune --prod }
  # The Prisma CLI (a dev dependency) is needed on the hub for `migrate deploy`.
  # It gets its own small folder so the API keeps production dependencies only.
  New-Item -ItemType Directory -Force -Path 'prisma-cli' | Out-Null
  Set-Content -Path 'prisma-cli\package.json' -Value '{"name":"hub-prisma-cli","private":true}' -Encoding ASCII
  Invoke-Checked 'api: prisma cli' { & npm install --prefix prisma-cli "prisma@$prismaVersion" --no-audit --no-fund --loglevel=error }
  # Pruning can remove the generated client - generate it again with that CLI.
  Invoke-Checked 'api: prisma generate (production tree)' { & node 'prisma-cli\node_modules\prisma\build\index.js' generate }
  if (-not (Test-Path 'node_modules\.prisma\client\index.js')) { throw 'the generated Prisma client is missing' }
} finally { Pop-Location }
$apiStage = Join-Path $stage 'api'
New-Item -ItemType Directory -Force -Path $apiStage | Out-Null
foreach ($dir in 'dist', 'node_modules', 'prisma', 'prisma-cli') {
  Copy-Tree -From (Join-Path $apiSrc $dir) -To (Join-Path $apiStage $dir)
}
Copy-Item -Path (Join-Path $apiSrc 'package.json') -Destination $apiStage

# ---- admin / pos / kds (Next.js standalone) --------------------------------------
# Same-origin API + socket, exactly like the cloud images (deploy-web.yml). They go
# into .env.production.local because PowerShell cannot set an EMPTY env variable,
# and NEXT_PUBLIC_SOCKET_BASE_URL must be empty, not unset.
$nextEnv = @{
  admin = @('NEXT_PUBLIC_API_BASE_URL=/api', 'NEXT_PUBLIC_SOCKET_BASE_URL=', 'NEXT_PUBLIC_SOCKET_PATH=/socket.io',
            'NEXT_PUBLIC_CUSTOMER_URL_TEMPLATE=https://{slug}.artrestos.am/qr-menu?qr={qr}')
  pos   = @('NEXT_PUBLIC_API_BASE_URL=/api', 'NEXT_PUBLIC_SOCKET_BASE_URL=', 'NEXT_PUBLIC_SOCKET_PATH=/socket.io')
  kds   = @('NEXT_PUBLIC_API_BASE_URL=/api', 'NEXT_PUBLIC_SOCKET_BASE_URL=', 'NEXT_PUBLIC_SOCKET_PATH=/socket.io')
}
$env:NEXT_OUTPUT = 'standalone'
foreach ($app in 'admin', 'pos', 'kds') {
  $appSrc = Join-Path $src $app
  Copy-Tree -From (Join-Path $repo $app) -To $appSrc -ExcludeDirs @('node_modules', '.next', '.git') -ExcludeFiles $EnvFiles
  Use-HoistedModules $appSrc
  [System.IO.File]::WriteAllText((Join-Path $appSrc '.env.production.local'), (($nextEnv[$app] -join "`n") + "`n"))
  Push-Location $appSrc
  try {
    Invoke-Checked "${app}: install" { & pnpm install --frozen-lockfile }
    Invoke-Checked "${app}: build" { & pnpm build }
  } finally { Pop-Location }
  $standalone = Join-Path $appSrc '.next\standalone'
  if (-not (Test-Path (Join-Path $standalone 'server.js'))) {
    throw "${app}: .next\standalone\server.js is missing (next.config.mjs must turn on standalone output when NEXT_OUTPUT=standalone)"
  }
  $appStage = Join-Path $stage $app
  Copy-Tree -From $standalone -To $appStage
  Copy-Tree -From (Join-Path $appSrc '.next\static') -To (Join-Path $appStage '.next\static')
  if (Test-Path (Join-Path $appSrc 'public')) { Copy-Tree -From (Join-Path $appSrc 'public') -To (Join-Path $appStage 'public') }
  # Build-time env file must not ship.
  Remove-Item -Path (Join-Path $appStage '.env.production.local') -Force -ErrorAction SilentlyContinue
}
Remove-Item Env:\NEXT_OUTPUT

# ---- hub scripts + release metadata -------------------------------------------------
$hubStage = Join-Path $stage 'hub'
Copy-Tree -From (Join-Path $PSScriptRoot 'hub') -To $hubStage
Copy-Item -Path (Join-Path $repo 'api\.env.edge.example') -Destination (Join-Path $hubStage 'env.edge.example')
Invoke-Checked 'api environment from the compose file' {
  & node (Join-Path $hubStage 'api-env.cjs') (Join-Path $repo 'api\docker-compose.edge.yml') (Join-Path $stage 'api-env.json')
}
$releaseInfo = [ordered]@{
  bundle = $Bundle; apiBuild = $ApiBuild; runtime = $runtimeId
  builtAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}
[System.IO.File]::WriteAllText((Join-Path $stage 'release.json'), (($releaseInfo | ConvertTo-Json) + "`n"))

$appZipName = "hub-app-win-x64-$Bundle.zip"
$appZip = Join-Path $OutDir $appZipName
New-Zip -Folder $stage -ZipPath $appZip

# ---- runtime: node.exe + PostgreSQL + VC++ runtime ------------------------------------
$runtimeZipName = "hub-runtime-win-x64-$runtimeId.zip"
$runtimeZip = Join-Path $OutDir $runtimeZipName
$runtimeEntry = [ordered]@{ id = $runtimeId; file = $runtimeZipName }
if (-not $SkipRuntime) {
  $dl = Join-Path $work 'dl'
  $rt = Join-Path $work 'runtime'
  New-Item -ItemType Directory -Force -Path $dl, $rt, (Join-Path $rt 'node'), (Join-Path $rt 'tools') | Out-Null

  $nodeName = "node-v$NodeVersion-win-x64"
  Write-Host "==> download Node.js $NodeVersion" -ForegroundColor Cyan
  Invoke-WebRequest -Uri "https://nodejs.org/dist/v$NodeVersion/$nodeName.zip" -OutFile (Join-Path $dl 'node.zip') -UseBasicParsing
  Invoke-Checked 'unpack node.exe' { & $SystemTar -xf (Join-Path $dl 'node.zip') -C $dl "$nodeName/node.exe" "$nodeName/LICENSE" }
  Copy-Item -Path (Join-Path $dl "$nodeName\node.exe"), (Join-Path $dl "$nodeName\LICENSE") -Destination (Join-Path $rt 'node')

  Write-Host "==> download PostgreSQL $PgVersion" -ForegroundColor Cyan
  Invoke-WebRequest -Uri "https://get.enterprisedb.com/postgresql/postgresql-$PgVersion-windows-x64-binaries.zip" `
    -OutFile (Join-Path $dl 'pgsql.zip') -UseBasicParsing
  # Server + client tools only: no pgAdmin, StackBuilder, docs, headers or debug symbols.
  Invoke-Checked 'unpack PostgreSQL' { & $SystemTar -xf (Join-Path $dl 'pgsql.zip') -C $rt 'pgsql/bin' 'pgsql/lib' 'pgsql/share' }
  foreach ($exe in 'initdb.exe', 'pg_ctl.exe', 'postgres.exe', 'psql.exe', 'createdb.exe') {
    if (-not (Test-Path (Join-Path $rt "pgsql\bin\$exe"))) { throw "PostgreSQL bundle is missing $exe" }
  }

  Write-Host '==> download the VC++ runtime installer' -ForegroundColor Cyan
  Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile (Join-Path $rt 'vc_redist.x64.exe') -UseBasicParsing

  # The installer unpacks the app zip with this (Node handles long paths).
  Copy-Item -Path (Join-Path $PSScriptRoot 'hub\unzip.cjs') -Destination (Join-Path $rt 'tools')

  New-Zip -Folder $rt -ZipPath $runtimeZip
}
if (Test-Path $runtimeZip) {
  $runtimeEntry.sha256 = Get-Sha256 $runtimeZip
  $runtimeEntry.size = (Get-Item $runtimeZip).Length
} else {
  Write-Host 'runtime zip not built (-SkipRuntime): fill runtime.sha256 / size from the published one' -ForegroundColor Yellow
}

# ---- manifest ---------------------------------------------------------------------------
$manifest = [ordered]@{
  schema = 1
  bundle = $Bundle
  apiBuild = $ApiBuild
  builtAt = $releaseInfo.builtAt
  runtime = $runtimeEntry
  app = [ordered]@{ file = $appZipName; sha256 = (Get-Sha256 $appZip); size = (Get-Item $appZip).Length }
}
[System.IO.File]::WriteAllText((Join-Path $OutDir 'hub-windows.json'), (($manifest | ConvertTo-Json -Depth 5) + "`n"))

Remove-Item -Path $work -Recurse -Force -ErrorAction SilentlyContinue
Write-Host ''
Write-Host "Bundle ready in $OutDir" -ForegroundColor Green
Get-ChildItem -Path $OutDir -File | ForEach-Object { '  {0,-60} {1,8:N1} MB' -f $_.Name, ($_.Length / 1MB) } | Write-Host
