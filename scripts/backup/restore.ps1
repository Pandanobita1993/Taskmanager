#requires -Version 5.1
<#
  TaskFlow - Khoi phuc (tai nap) ban sao luu len Supabase moi hoac PostgreSQL thuan.
  Ho tro ca 2 nguon sao luu:
    1) Ban sao luu tu backup.ps1 (thu muc TaskFlow_YYYY-MM-DD_HHmm hoac file .7z)
    2) Ban sao luu xuat thu cong tu giao dien Quan tri Web (TaskFlow_Backup_YYYY-MM-DD_HHmm)

  Che do dich (-Target):
    - supabase : Nap day du vao 1 project Supabase moi (buckets, auth.users, schema, data, triggers, storage files)
    - postgres : Nap vao PostgreSQL thuan (tu dong loai bo RLS/trigger phu thuoc schema auth/storage cua Supabase)

  Vi du:
    .\restore.ps1 -BackupPath "D:\TaskFlow-Backups\TaskFlow_2026-12-15_1630.7z" `
                  -Target supabase `
                  -TargetDbUrl "postgresql://postgres.NEWREF:PASS@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres" `
                  -TargetSupabaseUrl "https://NEWREF.supabase.co" `
                  -TargetServiceRoleKey "eyJ..."
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath,

  [Parameter(Mandatory = $true)]
  [string]$TargetDbUrl,

  [ValidateSet('supabase', 'postgres')]
  [string]$Target = 'supabase',

  [string]$TargetSupabaseUrl = '',
  [string]$TargetServiceRoleKey = '',
  [string]$ZipPassword = '',
  [string]$PgBin = '',
  [switch]$SkipStorage,
  [switch]$SkipAuth,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not (Test-Path -LiteralPath $BackupPath)) {
  throw "Khong tim thay ban sao luu tai: $BackupPath"
}

if (-not $Force) {
  Write-Host "CANH BAO: Thao tac nay se nap du lieu vao co so du lieu dich:" -ForegroundColor Yellow
  Write-Host ("  Che do dich : {0}" -f $Target) -ForegroundColor Yellow
  Write-Host ("  Nguon       : {0}" -f $BackupPath) -ForegroundColor Yellow
  $confirm = Read-Host "Go 'RESTORE' de xac nhan tiep tuc"
  if ($confirm -ne 'RESTORE') {
    Write-Host 'Da huy thao tac khoi phuc.'
    exit 0
  }
}

$pgBinDir = Find-PgBin $PgBin
$psql = Join-Path $pgBinDir 'psql.exe'
$sevenZip = Find-7Zip ''
$env:PGCLIENTENCODING = 'UTF8'

$tempExtracted = $null
try {
  $isDir = (Get-Item -LiteralPath $BackupPath).PSIsContainer
  $workDir = if ($isDir) {
    (Resolve-Path -LiteralPath $BackupPath).Path
  } else {
    $tempExtracted = Expand-BackupArchive $BackupPath $sevenZip $ZipPassword
    $tempExtracted
  }

  $manifestPath = Join-Path $workDir 'manifest.json'
  $manifest = if (Test-Path -LiteralPath $manifestPath) {
    Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  } else {
    $null
  }

  if ($manifest) {
    Write-Step ("Doc manifest: ban sao luu tao luc {0}, gom {1} bang" -f $manifest.created_at, $manifest.tables.Count)
  }

  $closedDir = Join-Path $workDir 'closed'
  $storageDir = Join-Path $workDir 'storage'
  $schemaFile = Join-Path $closedDir 'schema.sql'
  $dataFile = Join-Path $closedDir 'data.sql'
  $webUpsertFile = Join-Path $closedDir 'data-upsert.sql'

  # ---------- 1. KHOI PHUC BUCKET STORAGE (neu dich la Supabase) ----------
  $bucketsJson = Join-Path $closedDir 'storage-buckets.json'
  if ($Target -eq 'supabase' -and $TargetSupabaseUrl -and $TargetServiceRoleKey -and (Test-Path -LiteralPath $bucketsJson)) {
    $buckets = Get-Content -LiteralPath $bucketsJson -Raw -Encoding UTF8 | ConvertFrom-Json
    $headers = @{
      Authorization  = "Bearer $TargetServiceRoleKey"
      apikey         = $TargetServiceRoleKey
      'Content-Type' = 'application/json'
    }
    foreach ($b in $buckets) {
      Write-Step ("Dam bao Storage bucket ton tai: {0}" -f $b.id)
      $body = @{ id = $b.id; name = $b.name; public = [bool]$b.public } | ConvertTo-Json
      try {
        Invoke-RestMethod -Method Post -Uri ("{0}/storage/v1/bucket" -f $TargetSupabaseUrl.TrimEnd('/')) -Headers $headers -Body $body | Out-Null
      } catch {
        # Bucket da ton tai -> bo qua
      }
    }
  } elseif ($Target -eq 'supabase' -and $TargetSupabaseUrl -and $TargetServiceRoleKey) {
    # Ban sao luu tu Web: dam bao bucket mac dinh task-proofs ton tai
    $headers = @{
      Authorization  = "Bearer $TargetServiceRoleKey"
      apikey         = $TargetServiceRoleKey
      'Content-Type' = 'application/json'
    }
    $body = @{ id = 'task-proofs'; name = 'task-proofs'; public = $false } | ConvertTo-Json
    try {
      Invoke-RestMethod -Method Post -Uri ("{0}/storage/v1/bucket" -f $TargetSupabaseUrl.TrimEnd('/')) -Headers $headers -Body $body | Out-Null
    } catch {}
  }

  # ---------- 2. KHOI PHUC AUTH.USERS (neu dich la Supabase va co auth-data.sql) ----------
  $authDataFile = Join-Path $closedDir 'auth-data.sql'
  if ($Target -eq 'supabase' -and (-not $SkipAuth) -and (Test-Path -LiteralPath $authDataFile)) {
    Write-Step 'Khoi phuc tai khoan dang nhap (auth.users & auth.identities)'
    $authWrapper = Join-Path ([System.IO.Path]::GetTempPath()) ("restore_auth_" + [guid]::NewGuid().ToString('N') + '.sql')
    $pAuth = ConvertTo-PsqlPath $authDataFile
    $sqlText = "SET session_replication_role = replica;`n\i '$pAuth'`nSET session_replication_role = origin;`n"
    [System.IO.File]::WriteAllText($authWrapper, $sqlText, (New-Object System.Text.UTF8Encoding($false)))
    try {
      Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=0', '-f', $authWrapper) -AllowFail | Out-Null
    } finally {
      Remove-Item -LiteralPath $authWrapper -ErrorAction SilentlyContinue
    }
  }

  # ---------- 3. KHOI PHUC CAU TRUC (SCHEMA) ----------
  if (Test-Path -LiteralPath $schemaFile) {
    if ($Target -eq 'supabase') {
      Write-Step 'Nap cau truc bang, RPC va RLS (schema.sql -> Supabase)'
      Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=0', '-f', $schemaFile) -AllowFail | Out-Null
    } else {
      Write-Step 'Chuan hoa schema.sql cho PostgreSQL thuan (loai bo phu thuoc Supabase auth/storage)'
      $rawLines = Get-Content -LiteralPath $schemaFile -Encoding UTF8
      $cleanLines = New-Object System.Collections.Generic.List[string]
      $stripped = New-Object System.Collections.Generic.List[string]
      $cleanLines.Add('CREATE EXTENSION IF NOT EXISTS pgcrypto;')
      foreach ($line in $rawLines) {
        if ($line -match '(?i)\b(anon|authenticated|service_role|supabase_admin|authenticator|dashboard_user)\b') {
          $stripped.Add($line); continue
        }
        if ($line -match '(?i)REFERENCES\s+"?auth"?\."?users"?') {
          $stripped.Add($line); continue
        }
        if ($line -match '(?i)CREATE\s+POLICY\b.*\bauth\.(uid|role|jwt)\b') {
          $stripped.Add($line); continue
        }
        if ($line -match '(?i)SCHEMA\s+"?(auth|storage|extensions|graphql_public|realtime|vault)"?') {
          $stripped.Add($line); continue
        }
        $cleanLines.Add($line)
      }
      $pgSchemaFile = Join-Path ([System.IO.Path]::GetTempPath()) ("schema_postgres_" + [guid]::NewGuid().ToString('N') + '.sql')
      [System.IO.File]::WriteAllLines($pgSchemaFile, $cleanLines, (New-Object System.Text.UTF8Encoding($false)))
      $strippedLog = Join-Path $workDir 'postgres-stripped-clauses.log'
      [System.IO.File]::WriteAllLines($strippedLog, $stripped, (New-Object System.Text.UTF8Encoding($false)))
      Write-Host ("  Da ghi {0} dong phu thuoc Supabase bi loai bo vao: {1}" -f $stripped.Count, $strippedLog) -ForegroundColor DarkYellow
      try {
        Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=0', '-f', $pgSchemaFile) -AllowFail | Out-Null
      } finally {
        Remove-Item -LiteralPath $pgSchemaFile -ErrorAction SilentlyContinue
      }
    }
  } else {
    Write-Host 'Ban sao luu khong kem schema.sql (ban sao luu Web). Dam bao DB dich da chay cac file migration .sql trong repo truoc.' -ForegroundColor Yellow
  }

  # ---------- 4. KHOI PHUC DU LIEU ----------
  if (Test-Path -LiteralPath $dataFile) {
    Write-Step 'Nap toan bo du lieu bang (data.sql voi session_replication_role = replica)'
    $dataWrapper = Join-Path ([System.IO.Path]::GetTempPath()) ("restore_data_" + [guid]::NewGuid().ToString('N') + '.sql')
    $pData = ConvertTo-PsqlPath $dataFile
    $sqlText = "SET session_replication_role = replica;`n\i '$pData'`nSET session_replication_role = origin;`n"
    [System.IO.File]::WriteAllText($dataWrapper, $sqlText, (New-Object System.Text.UTF8Encoding($false)))
    try {
      Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=1', '-f', $dataWrapper) | Out-Null
    } finally {
      Remove-Item -LiteralPath $dataWrapper -ErrorAction SilentlyContinue
    }
  } elseif (Test-Path -LiteralPath $webUpsertFile) {
    Write-Step 'Nap toan bo du lieu tu ban sao luu Web (closed/data-upsert.sql)'
    Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=1', '-f', $webUpsertFile) | Out-Null
  } else {
    throw 'Khong tim thay closed/data.sql hoac closed/data-upsert.sql trong ban sao luu.'
  }

  # ---------- 5. TRIGGER AUTH & CRON (neu dich la Supabase) ----------
  if ($Target -eq 'supabase') {
    $trigFile = Join-Path $closedDir 'auth-triggers.sql'
    if ((Test-Path -LiteralPath $trigFile) -and (Get-Item -LiteralPath $trigFile).Length -gt 0) {
      Write-Step 'Khoi phuc trigger tren auth.users'
      Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=0', '-f', $trigFile) -AllowFail | Out-Null
    }
    $cronFile = Join-Path $closedDir 'cron-jobs.sql'
    if ((Test-Path -LiteralPath $cronFile) -and (Get-Item -LiteralPath $cronFile).Length -gt 0) {
      Write-Step 'Khoi phuc lich pg_cron'
      Invoke-Native $psql @("--dbname=$TargetDbUrl", '-X', '-v', 'ON_ERROR_STOP=0', '-f', $cronFile) -AllowFail | Out-Null
    }
  }

  # ---------- 6. TAI ANH BANG CHUNG LEN STORAGE ----------
  if ((-not $SkipStorage) -and $Target -eq 'supabase' -and $TargetSupabaseUrl -and $TargetServiceRoleKey -and (Test-Path -LiteralPath $storageDir)) {
    $bucketDirs = Get-ChildItem -LiteralPath $storageDir -Directory
    foreach ($bDir in $bucketDirs) {
      $files = Get-ChildItem -LiteralPath $bDir.FullName -Recurse -File
      Write-Step ("Tai {0} file len bucket '{1}'" -f $files.Count, $bDir.Name)
      foreach ($f in $files) {
        $rel = $f.FullName.Substring($bDir.FullName.Length).TrimStart('\', '/') -replace '\\', '/'
        $encoded = ($rel.Split('/') | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
        $uri = "{0}/storage/v1/object/{1}/{2}" -f $TargetSupabaseUrl.TrimEnd('/'), $bDir.Name, $encoded
        $headers = @{
          Authorization  = "Bearer $TargetServiceRoleKey"
          apikey         = $TargetServiceRoleKey
          'x-upsert'     = 'true'
          'Content-Type' = (Get-MimeType $f.Name)
        }
        try {
          Invoke-RestMethod -Method Post -Uri $uri -Headers $headers -InFile $f.FullName | Out-Null
        } catch {
          Write-Host ("  Loi tai len {0}/{1}: {2}" -f $bDir.Name, $rel, $_.Exception.Message) -ForegroundColor Yellow
        }
      }
    }
  }

  # ---------- 7. DOI CHIEU SO DONG VOI MANIFEST ----------
  if ($manifest -and $manifest.tables) {
    Write-Step 'Doi chieu so dong sau khi khoi phuc voi manifest.json'
    $mismatch = 0
    foreach ($t in $manifest.tables) {
      $tName = $t.name
      $expected = [long]$t.rows
      try {
        $actualRaw = Invoke-PsqlQuery $pgBinDir $TargetDbUrl ("select count(*) from public.""{0}"";" -f ($tName -replace '"', '""'))
        $actual = [long]$actualRaw[0]
        if ($actual -lt $expected) {
          $mismatch++
          Write-Host ("  [LECH] {0}: mong doi {1}, thuc te {2}" -f $tName, $expected, $actual) -ForegroundColor Yellow
        } else {
          Write-Host ("  [OK]   {0}: {1} dong" -f $tName, $actual) -ForegroundColor Green
        }
      } catch {
        $mismatch++
        Write-Host ("  [LOI]  Khong dem duoc bang {0}" -f $tName) -ForegroundColor Red
      }
    }
    if ($mismatch -eq 0) {
      Write-Host 'DOI CHIEU HOAN HAO: Tat ca cac bang deu khop so dong!' -ForegroundColor Green
    } else {
      Write-Host ("Hoan tat voi {0} bang can kiem tra lai." -f $mismatch) -ForegroundColor Yellow
    }
  }

  Write-Host ''
  Write-Host 'KHOI PHUC HOAN TAT!' -ForegroundColor Green
} finally {
  if ($tempExtracted -and (Test-Path -LiteralPath $tempExtracted)) {
    Remove-Item -LiteralPath $tempExtracted -Recurse -Force -ErrorAction SilentlyContinue
  }
}
