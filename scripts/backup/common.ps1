# Shared helpers for TaskFlow backup / restore scripts (ASCII only for Windows PowerShell 5.1)

function Write-Step([string]$Message) {
  Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $Message) -ForegroundColor Cyan
}

function Read-EnvFile([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    throw "Khong tim thay file cau hinh: $Path (copy .env.backup.example thanh .env.backup roi dien thong tin)"
  }
  $cfg = @{}
  foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
    $trim = $line.Trim()
    if (-not $trim -or $trim.StartsWith('#')) { continue }
    $idx = $trim.IndexOf('=')
    if ($idx -lt 1) { continue }
    $key = $trim.Substring(0, $idx).Trim()
    $value = $trim.Substring($idx + 1).Trim().Trim('"').Trim("'")
    $cfg[$key] = $value
  }
  return $cfg
}

function Find-PgBin([string]$Preferred) {
  if ($Preferred -and (Test-Path -LiteralPath (Join-Path $Preferred 'pg_dump.exe'))) { return $Preferred }
  $cmd = Get-Command pg_dump.exe -ErrorAction SilentlyContinue
  if ($cmd) { return Split-Path -Parent $cmd.Source }
  $roots = @("$env:ProgramFiles\PostgreSQL", "${env:ProgramFiles(x86)}\PostgreSQL") | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
  foreach ($root in $roots) {
    $candidate = Get-ChildItem -LiteralPath $root -Directory |
      Sort-Object { [int]($_.Name -replace '[^0-9].*$', '0') } -Descending |
      ForEach-Object { Join-Path $_.FullName 'bin' } |
      Where-Object { Test-Path -LiteralPath (Join-Path $_ 'pg_dump.exe') } |
      Select-Object -First 1
    if ($candidate) { return $candidate }
  }
  throw "Chua cai PostgreSQL client (pg_dump/psql). Cai ban 17 tro len: winget install PostgreSQL.PostgreSQL.17 (hoac dat PG_BIN trong .env.backup)"
}

function Find-7Zip([string]$Preferred) {
  if ($Preferred -and (Test-Path -LiteralPath $Preferred)) { return $Preferred }
  $cmd = Get-Command 7z.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($p in @("$env:ProgramFiles\7-Zip\7z.exe", "${env:ProgramFiles(x86)}\7-Zip\7z.exe")) {
    if ($p -and (Test-Path -LiteralPath $p)) { return $p }
  }
  return $null
}

function Invoke-Native([string]$Exe, [string[]]$Arguments, [switch]$AllowFail) {
  & $Exe @Arguments
  $code = $LASTEXITCODE
  if ($code -ne 0 -and -not $AllowFail) {
    throw ("Lenh that bai ({0}): {1}" -f $code, (Split-Path -Leaf $Exe))
  }
  return $code
}

# Run a SQL text through psql and return trimmed stdout lines (tuples only, unaligned)
function Invoke-PsqlQuery([string]$PgBin, [string]$DbUrl, [string]$Sql, [string]$OutFile) {
  $tmp = [System.IO.Path]::GetTempFileName() + '.sql'
  [System.IO.File]::WriteAllText($tmp, $Sql, (New-Object System.Text.UTF8Encoding($false)))
  try {
    $psql = Join-Path $PgBin 'psql.exe'
    if ($OutFile) {
      Invoke-Native $psql @("--dbname=$DbUrl", '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-f', $tmp, '-o', $OutFile) | Out-Null
      return $null
    }
    $result = & $psql "--dbname=$DbUrl" -X -q -A -t -v ON_ERROR_STOP=1 -f $tmp
    if ($LASTEXITCODE -ne 0) { throw "psql query that bai" }
    return @($result | Where-Object { $_ -ne $null -and $_.Trim() -ne '' } | ForEach-Object { $_.Trim() })
  } finally {
    Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
  }
}

function ConvertTo-PsqlPath([string]$Path) {
  # psql meta-commands treat backslash as escape -> use forward slashes, escape single quotes
  return ($Path -replace '\\', '/') -replace "'", "''"
}

function Get-FileSha256([string]$Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Expand-BackupArchive([string]$BackupPath, [string]$SevenZip, [string]$Password) {
  if ((Get-Item -LiteralPath $BackupPath).PSIsContainer) { return (Resolve-Path -LiteralPath $BackupPath).Path }
  if (-not $SevenZip) { throw "Ban sao luu dang nen .7z nhung may chua cai 7-Zip" }
  if (-not $Password) {
    $secure = Read-Host 'Nhap mat khau giai nen ban sao luu' -AsSecureString
    $Password = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  }
  $dest = Join-Path ([System.IO.Path]::GetTempPath()) ("taskflow_restore_" + [guid]::NewGuid().ToString('N'))
  Invoke-Native $SevenZip @('x', $BackupPath, "-o$dest", "-p$Password", '-y') | Out-Null
  return $dest
}

function Get-MimeType([string]$FileName) {
  switch ([System.IO.Path]::GetExtension($FileName).ToLowerInvariant()) {
    '.png' { 'image/png' } '.jpg' { 'image/jpeg' } '.jpeg' { 'image/jpeg' } '.webp' { 'image/webp' }
    '.gif' { 'image/gif' } '.pdf' { 'application/pdf' } '.json' { 'application/json' }
    default { 'application/octet-stream' }
  }
}
