#requires -Version 5.1
<#
  TaskFlow - Dang ky / go bo lich sao luu tu dong tren Windows Task Scheduler.
  Co che:
    - Windows Task Scheduler se kich hoat moi ngay vao gio chi dinh (mac dinh 12:30 trua,
      hoac chay bu ngay khi may bat len nho co StartWhenAvailable).
    - Script backup.ps1 chay kem co -IfDue: chi thuc su sao luu khi da du 90 ngay (3 thang)
      ke tu lan sao luu thanh cong gan nhat (theo BACKUP_INTERVAL_DAYS trong .env.backup).
    - Nho vay may co tat dung ngay hen thi hom sau bat may len van tu dong sao luu du chu ky 3 thang!

  Cach dung:
    .\schedule-task.ps1                # Dang ky lich tu dong
    .\schedule-task.ps1 -RunNow        # Dang ky xong chay sao luu ngay 1 ban dau tien
    .\schedule-task.ps1 -Unregister    # Go bo lich tu dong
#>
param(
  [string]$TaskName = 'TaskFlow-Quarterly-Backup',
  [string]$DailyCheckTime = '12:30',
  [switch]$RunNow,
  [switch]$Unregister
)

$ErrorActionPreference = 'Stop'

if ($Unregister) {
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Da go bo lich sao luu tu dong '$TaskName'." -ForegroundColor Green
  } else {
    Write-Host "Khong tim thay lich '$TaskName' tren may nay." -ForegroundColor Yellow
  }
  exit 0
}

$backupScript = Join-Path $PSScriptRoot 'backup.ps1'
$envFile = Join-Path $PSScriptRoot '.env.backup'

if (-not (Test-Path -LiteralPath $envFile)) {
  throw "Chua co file cau hinh $envFile. Hay copy .env.backup.example thanh .env.backup va dien thong tin truoc."
}

$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$argStr = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$backupScript`" -IfDue"

$action = New-ScheduledTaskAction -Execute $psExe -Argument $argStr -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $DailyCheckTime
$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2) `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description 'Kiem tra va sao luu dinh ky 3 thang/lan toan bo du lieu TaskFlow (Supabase DB + CSV + Storage) ve may quan tri.' `
  -Force | Out-Null

Write-Host "Da dang ky lich sao luu tu dong '$TaskName' thanh cong!" -ForegroundColor Green
Write-Host ("  - Kiem tra hang ngay luc {0} (chay bu ngay khi bat may neu gio do may tat)" -f $DailyCheckTime)
Write-Host '  - Tu dong sao luu moi 90 ngay (3 thang/lan) theo BACKUP_INTERVAL_DAYS trong .env.backup'

if ($RunNow) {
  Write-Host ''
  Write-Host 'Dang chay ban sao luu dau tien ngay bay gio...' -ForegroundColor Cyan
  & $psExe -NoProfile -ExecutionPolicy Bypass -File $backupScript
}
