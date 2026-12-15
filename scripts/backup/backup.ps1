#requires -Version 5.1
<#
  TaskFlow - Sao luu toan bo du lieu Supabase ve may nay.
  Tao 1 thu muc TaskFlow_<ngay> gom:
    closed\  : dinh dang DONG (pg_dump) -> nap lai Supabase / PostgreSQL gan nhu 100%
    open\    : dinh dang MO (CSV tung bang + schema.json) -> nap vao CSDL khac / mo bang Excel
    storage\ : file anh bang chung trong Supabase Storage
    manifest.json : so dong tung bang + ma kiem tra SHA256
  Tham so:
    -IfDue  : chi chay khi da qua BACKUP_INTERVAL_DAYS ngay ke tu lan sao luu gan nhat (dung cho lich tu dong)
#>
param(
  [string]$EnvFile = (Join-Path $PSScriptRoot '.env.backup'),
  [switch]$IfDue
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

$cfg = Read-EnvFile $EnvFile
$dbUrl = $cfg['SUPABASE_DB_URL']
$backupRoot = $cfg['BACKUP_DIR']
if (-not $dbUrl) { throw 'Thieu SUPABASE_DB_URL trong .env.backup' }
if (-not $backupRoot) { throw 'Thieu BACKUP_DIR trong .env.backup' }
$intervalDays = if ($cfg['BACKUP_INTERVAL_DAYS']) { [int]$cfg['BACKUP_INTERVAL_DAYS'] } else { 90 }
$keep = if ($cfg['BACKUP_KEEP']) { [int]$cfg['BACKUP_KEEP'] } else { 8 }

New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
$statusFile = Join-Path $backupRoot 'last-backup.json'

if ($IfDue -and (Test-Path -LiteralPath $statusFile)) {
  $last = Get-Content -LiteralPath $statusFile -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($last.status -eq 'success') {
    $age = (New-TimeSpan -Start ([datetime]$last.finished_at) -End (Get-Date)).TotalDays
    if ($age -lt $intervalDays) {
      Write-Host ("Chua den han sao luu (lan gan nhat cach day {0:N0} ngay, chu ky {1} ngay). Bo qua." -f $age, $intervalDays)
      exit 0
    }
  }
}

$pgBin = Find-PgBin $cfg['PG_BIN']
$pgDump = Join-Path $pgBin 'pg_dump.exe'
$psql = Join-Path $pgBin 'psql.exe'
$env:PGCLIENTENCODING = 'UTF8'

$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$name = "TaskFlow_$stamp"
$out = Join-Path $backupRoot $name
$closed = Join-Path $out 'closed'
$open = Join-Path $out 'open'
$storageDir = Join-Path $out 'storage'
$logDir = Join-Path $backupRoot 'logs'
New-Item -ItemType Directory -Force -Path $closed, $open, $storageDir, $logDir | Out-Null
Start-Transcript -LiteralPath (Join-Path $logDir "$name.log") | Out-Null
$started = Get-Date

try {
  Write-Step "Bat dau sao luu -> $out"
  Write-Step ("pg_dump: " + (& $pgDump --version))

  # ---------- 1. DINH DANG DONG ----------
  Write-Step 'Xuat cau truc (schema.sql)'
  Invoke-Native $pgDump @("--dbname=$dbUrl", '--schema-only', '--schema=public', '--no-owner', '--quote-all-identifiers', '-f', (Join-Path $closed 'schema.sql')) | Out-Null

  Write-Step 'Xuat du lieu (data.sql)'
  Invoke-Native $pgDump @("--dbname=$dbUrl", '--data-only', '--schema=public', '--no-owner', '--quote-all-identifiers', '-f', (Join-Path $closed 'data.sql')) | Out-Null

  Write-Step 'Xuat ban custom (public.dump) cho pg_restore'
  Invoke-Native $pgDump @("--dbname=$dbUrl", '--format=custom', '--schema=public', '--no-owner', '-f', (Join-Path $closed 'public.dump')) | Out-Null

  Write-Step 'Xuat tai khoan dang nhap (auth-data.sql)'
  Invoke-Native $pgDump @("--dbname=$dbUrl", '--data-only', '--table=auth.users', '--table=auth.identities', '--no-owner', '-f', (Join-Path $closed 'auth-data.sql')) | Out-Null

  Write-Step 'Xuat trigger tren auth.users, bucket Storage, lich pg_cron'
  Invoke-PsqlQuery $pgBin $dbUrl "select pg_get_triggerdef(t.oid) || ';' from pg_trigger t where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal;" (Join-Path $closed 'auth-triggers.sql')
  Invoke-PsqlQuery $pgBin $dbUrl "select coalesce(json_agg(row_to_json(b)), '[]'::json) from (select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by id) b;" (Join-Path $closed 'storage-buckets.json')
  try {
    Invoke-PsqlQuery $pgBin $dbUrl "select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) from cron.job order by jobid;" (Join-Path $closed 'cron-jobs.sql')
  } catch {
    Write-Host 'Khong co pg_cron, bo qua lich tu dong.' -ForegroundColor DarkYellow
    Set-Content -LiteralPath (Join-Path $closed 'cron-jobs.sql') -Value '' -Encoding ASCII
  }

  # ---------- 2. DINH DANG MO ----------
  $tables = Invoke-PsqlQuery $pgBin $dbUrl "select tablename from pg_tables where schemaname = 'public' order by tablename;"
  Write-Step ("Xuat CSV cho {0} bang" -f $tables.Count)
  $csvDir = Join-Path $open 'csv'
  New-Item -ItemType Directory -Force -Path $csvDir | Out-Null
  $copyScript = New-Object System.Text.StringBuilder
  foreach ($t in $tables) {
    $ident = '"' + ($t -replace '"', '""') + '"'
    $target = ConvertTo-PsqlPath (Join-Path $csvDir "$t.csv")
    [void]$copyScript.AppendLine("\copy (select * from public.$ident) to '$target' with (format csv, header true, encoding 'UTF8')")
  }
  $authCsv = ConvertTo-PsqlPath (Join-Path $open 'auth_users.csv')
  [void]$copyScript.AppendLine("\copy (select id, email, phone, created_at, last_sign_in_at, raw_user_meta_data from auth.users order by created_at) to '$authCsv' with (format csv, header true, encoding 'UTF8')")
  $copyFile = Join-Path $out 'export-csv.sql'
  [System.IO.File]::WriteAllText($copyFile, $copyScript.ToString(), (New-Object System.Text.UTF8Encoding($false)))
  Invoke-Native $psql @("--dbname=$dbUrl", '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', $copyFile) | Out-Null
  Remove-Item -LiteralPath $copyFile

  Write-Step 'Xuat mo ta cau truc trung lap (schema.json)'
  $schemaSql = @"
select json_agg(json_build_object(
  'table', c.relname,
  'columns', (select json_agg(json_build_object(
      'name', a.attname,
      'type', format_type(a.atttypid, a.atttypmod),
      'nullable', not a.attnotnull,
      'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
  'constraints', (select json_agg(json_build_object('name', k.conname, 'type', k.contype, 'definition', pg_get_constraintdef(k.oid)))
    from pg_constraint k where k.conrelid = c.oid),
  'indexes', (select json_agg(pg_get_indexdef(i.indexrelid)) from pg_index i where i.indrelid = c.oid)
) order by c.relname)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p');
"@
  Invoke-PsqlQuery $pgBin $dbUrl $schemaSql (Join-Path $open 'schema.json')

  # ---------- 3. FILE STORAGE ----------
  $storageCount = 0
  $storageFailed = 0
  $supabaseUrl = $cfg['SUPABASE_URL']
  $serviceKey = $cfg['SUPABASE_SERVICE_ROLE_KEY']
  if ($supabaseUrl -and $serviceKey) {
    $objects = Invoke-PsqlQuery $pgBin $dbUrl "select bucket_id || '|' || name from storage.objects where name not like '%/.emptyFolderPlaceholder' order by bucket_id, name;"
    Write-Step ("Tai {0} file tu Storage" -f $objects.Count)
    $headers = @{ Authorization = "Bearer $serviceKey"; apikey = $serviceKey }
    foreach ($row in $objects) {
      $parts = $row.Split('|', 2)
      $bucket = $parts[0]; $objectName = $parts[1]
      $encoded = ($objectName.Split('/') | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
      $dest = Join-Path (Join-Path $storageDir $bucket) ($objectName -replace '/', '\')
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
      try {
        Invoke-WebRequest -UseBasicParsing -Uri ("{0}/storage/v1/object/{1}/{2}" -f $supabaseUrl.TrimEnd('/'), $bucket, $encoded) -Headers $headers -OutFile $dest | Out-Null
        $storageCount++
      } catch {
        $storageFailed++
        Write-Host ("  Loi tai {0}/{1}: {2}" -f $bucket, $objectName, $_.Exception.Message) -ForegroundColor Yellow
      }
    }
  } else {
    Write-Host 'Chua khai bao SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY -> bo qua file Storage.' -ForegroundColor DarkYellow
  }

  # ---------- 4. MANIFEST ----------
  Write-Step 'Dem so dong va tinh ma kiem tra'
  $countSql = ($tables | ForEach-Object { "select '$_' || '|' || count(*) from public.""$($_ -replace '"', '""')""" }) -join "`nunion all`n"
  $counts = @{}
  if ($tables.Count -gt 0) {
    foreach ($line in (Invoke-PsqlQuery $pgBin $dbUrl ($countSql + ';'))) {
      $p = $line.Split('|'); $counts[$p[0]] = [long]$p[1]
    }
  }
  $tableInfo = foreach ($t in $tables) {
    [ordered]@{ name = $t; rows = $counts[$t]; csv_sha256 = Get-FileSha256 (Join-Path $csvDir "$t.csv") }
  }
  $closedFiles = foreach ($f in Get-ChildItem -LiteralPath $closed -File) {
    [ordered]@{ file = $f.Name; bytes = $f.Length; sha256 = Get-FileSha256 $f.FullName }
  }
  $projectRef = if ($supabaseUrl -match 'https://([^.]+)\.') { $Matches[1] } else { '' }
  $manifest = [ordered]@{
    app = 'TaskFlow'
    format_version = 1
    created_at = (Get-Date).ToString('o')
    source_project = $projectRef
    pg_dump_version = (& $pgDump --version)
    server_version = (Invoke-PsqlQuery $pgBin $dbUrl 'show server_version;')[0]
    tables = @($tableInfo)
    auth_users = (Invoke-PsqlQuery $pgBin $dbUrl 'select count(*) from auth.users;')[0]
    closed_files = @($closedFiles)
    storage_files = $storageCount
    storage_failed = $storageFailed
  }
  $manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $out 'manifest.json') -Encoding UTF8

  # ---------- 5. NEN + MA HOA ----------
  $finalPath = $out
  $zipPassword = $cfg['BACKUP_ZIP_PASSWORD']
  $sevenZip = Find-7Zip $cfg['SEVEN_ZIP']
  if ($zipPassword -and $sevenZip) {
    Write-Step 'Nen va ma hoa AES-256 (.7z)'
    $archive = "$out.7z"
    Invoke-Native $sevenZip @('a', '-t7z', '-mhe=on', '-mx=7', "-p$zipPassword", $archive, (Join-Path $out '*')) | Out-Null
    Remove-Item -LiteralPath $out -Recurse -Force
    $finalPath = $archive
  } elseif ($zipPassword) {
    Write-Host 'Co BACKUP_ZIP_PASSWORD nhung chua cai 7-Zip -> giu thu muc chua ma hoa. Cai: winget install 7zip.7zip' -ForegroundColor Yellow
  } else {
    Write-Host 'CANH BAO: chua dat BACKUP_ZIP_PASSWORD -> ban sao luu KHONG duoc ma hoa.' -ForegroundColor Yellow
  }

  # ---------- 6. GIU TOI DA N BAN ----------
  $all = Get-ChildItem -LiteralPath $backupRoot | Where-Object { $_.Name -like 'TaskFlow_*' } | Sort-Object Name -Descending
  $all | Select-Object -Skip $keep | ForEach-Object {
    Write-Step ("Xoa ban cu: " + $_.Name)
    Remove-Item -LiteralPath $_.FullName -Recurse -Force
  }

  [ordered]@{
    status = 'success'
    started_at = $started.ToString('o')
    finished_at = (Get-Date).ToString('o')
    path = $finalPath
    tables = $tables.Count
    storage_files = $storageCount
    storage_failed = $storageFailed
  } | ConvertTo-Json | Set-Content -LiteralPath $statusFile -Encoding UTF8

  Write-Host ''
  Write-Host "HOAN TAT. Ban sao luu: $finalPath" -ForegroundColor Green
} catch {
  [ordered]@{ status = 'failed'; started_at = $started.ToString('o'); finished_at = (Get-Date).ToString('o'); error = $_.Exception.Message } |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $backupRoot 'last-backup-error.json') -Encoding UTF8
  Write-Host ("SAO LUU THAT BAI: " + $_.Exception.Message) -ForegroundColor Red
  if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force -ErrorAction SilentlyContinue }
  throw
} finally {
  Stop-Transcript | Out-Null
}
