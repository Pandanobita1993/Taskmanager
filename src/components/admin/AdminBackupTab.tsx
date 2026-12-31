import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Database,
  FolderOpen,
  HardDriveDownload,
  MonitorCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  chooseAdminBackupDirectory,
  getAdminBackupDirectoryInfo,
  getThisMachineId,
  getThisMachineLabel,
  loadAdminBackupCatalog,
  pickAndInspectBackupFolder,
  restoreBackupToTargetSupabase,
  runFullAdminBackup,
  saveAdminBackupConfig,
  setThisMachineLabel,
  type AdminBackupCatalogResult,
  type BackupProgress,
  type BackupRunSummary,
  type InspectedBackupPackage,
  type RestoreTableReport,
} from '../../lib/adminBackup';
import { formatVnNumber } from '../../lib/numberFormat';

function formatDateTimeVN(iso?: string | null): string {
  if (!iso) return 'Chưa từng sao lưu';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', { hour12: false });
}

export function AdminBackupTab() {
  const [machineId] = useState(getThisMachineId);
  const [machineLabel, setMachineLabelState] = useState(getThisMachineLabel);
  const [localFolder, setLocalFolder] = useState<string | null>(null);
  const [permissionGranted, setPermissionGranted] = useState(false);

  const [catalog, setCatalog] = useState<AdminBackupCatalogResult | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [intervalDays, setIntervalDays] = useState(90);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [includeStorage, setIncludeStorage] = useState(true);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [lastSummary, setLastSummary] = useState<BackupRunSummary | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  // Khôi phục / Tái nạp sang Supabase đích
  const [inspectedPkg, setInspectedPkg] = useState<InspectedBackupPackage | null>(null);
  const [targetUrl, setTargetUrl] = useState('');
  const [targetServiceKey, setTargetServiceKey] = useState('');
  const [restoreStorage, setRestoreStorage] = useState(true);
  const [confirmWord, setConfirmWord] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState('');
  const [restoreReports, setRestoreReports] = useState<RestoreTableReport[] | null>(null);

  const autoTriggeredRef = useRef(false);

  const reloadAll = useCallback(async () => {
    const [dirInfo, cat] = await Promise.all([
      getAdminBackupDirectoryInfo(),
      loadAdminBackupCatalog(),
    ]);
    setLocalFolder(dirInfo.folderName);
    setPermissionGranted(dirInfo.permissionGranted);
    setCatalog(cat);
    setNowMs(Date.now());
    setIntervalDays(cat.config.interval_days || 90);
    setAutoEnabled(cat.config.auto_backup_enabled ?? true);
    setLoadingCatalog(false);
    return { dirInfo, cat };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { dirInfo, cat } = await reloadAll();
        if (cancelled || autoTriggeredRef.current) return;

        // Tự động chạy sao lưu định kỳ nếu ĐÚNG máy quản trị đã chỉ định, đã tới hạn 90 ngày và thư mục đã có quyền ghi
        const isThisDesignated = Boolean(
          cat.config.designated_machine_id && cat.config.designated_machine_id === machineId
        );
        const lastTime = cat.config.last_backup_at ? new Date(cat.config.last_backup_at).getTime() : 0;
        const cycleMs = (cat.config.interval_days || 90) * 86400 * 1000;
        const isDue = !lastTime || Date.now() - lastTime >= cycleMs;

        if (isThisDesignated && cat.config.auto_backup_enabled && isDue && dirInfo.folderName && dirInfo.permissionGranted) {
          autoTriggeredRef.current = true;
          setBusy(true);
          try {
            const summary = await runFullAdminBackup({
              triggerMode: 'scheduled_auto',
              includeStorage: true,
              askPermission: false,
              onProgress: (p) => { if (!cancelled) setProgress(p); },
            });
            if (!cancelled) {
              setLastSummary(summary);
              setNotice({
                tone: 'ok',
                text: `Đã tự động sao lưu định kỳ (${cat.config.interval_days} ngày/lần) thành công vào thư mục "${summary.folderName}"!`,
              });
              await reloadAll();
            }
          } catch {
            // Nếu trình duyệt yêu cầu thao tác bấm chuột mới cho ghi thì nhắc trên giao diện
          } finally {
            if (!cancelled) {
              setBusy(false);
              setProgress(null);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadingCatalog(false);
          setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Không tải được thông tin sao lưu.' });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [machineId, reloadAll]);

  const isThisMachineDesignated = Boolean(
    catalog?.config.designated_machine_id && catalog.config.designated_machine_id === machineId
  );

  const dueStatus = useMemo(() => {
    const lastIso = catalog?.config.last_backup_at;
    const cycle = catalog?.config.interval_days || 90;
    if (!lastIso) return { isDue: true, nextDateText: 'Cần sao lưu bản đầu tiên', daysRemaining: 0 };
    const lastMs = new Date(lastIso).getTime();
    const nextMs = lastMs + cycle * 86400 * 1000;
    const daysRemaining = Math.ceil((nextMs - nowMs) / (86400 * 1000));
    return {
      isDue: daysRemaining <= 0,
      nextDateText: new Date(nextMs).toLocaleDateString('vi-VN'),
      daysRemaining,
    };
  }, [catalog, nowMs]);

  const totalCatalogRows = useMemo(
    () => (catalog?.tables || []).reduce((acc, t) => acc + (t.rows || 0), 0),
    [catalog]
  );

  const handleDesignateThisMachine = async () => {
    setNotice(null);
    try {
      const chosenName = await chooseAdminBackupDirectory();
      setLocalFolder(chosenName);
      setPermissionGranted(true);
      setThisMachineLabel(machineLabel);

      if (catalog?.rpcInstalled) {
        await saveAdminBackupConfig({
          designated_machine_id: machineId,
          designated_machine_label: machineLabel.trim() || 'Máy Quản trị Windows',
          designated_folder_name: chosenName,
          interval_days: intervalDays,
          auto_backup_enabled: autoEnabled,
        });
      }
      await reloadAll();
      setNotice({
        tone: 'ok',
        text: `Đã chỉ định máy "${machineLabel}" làm máy sao lưu chính (thư mục: ${chosenName}, chu kỳ ${intervalDays} ngày/lần).`,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Không thể chọn thư mục sao lưu.' });
    }
  };

  const handleSaveScheduleConfig = async () => {
    setNotice(null);
    setThisMachineLabel(machineLabel);
    if (!catalog?.rpcInstalled) {
      setNotice({
        tone: 'warn',
        text: 'Hãy chạy file supabase-admin-backup-migration.sql trong Supabase SQL Editor để đồng bộ cấu hình máy sao lưu lên hệ thống.',
      });
      return;
    }
    try {
      await saveAdminBackupConfig({
        designated_machine_id: isThisMachineDesignated ? machineId : catalog.config.designated_machine_id,
        designated_machine_label: isThisMachineDesignated
          ? machineLabel.trim() || 'Máy Quản trị Windows'
          : catalog.config.designated_machine_label,
        designated_folder_name: isThisMachineDesignated
          ? localFolder
          : catalog.config.designated_folder_name,
        interval_days: Math.max(1, Math.min(365, Number(intervalDays) || 90)),
        auto_backup_enabled: autoEnabled,
      });
      await reloadAll();
      setNotice({ tone: 'ok', text: `Đã lưu lịch sao lưu định kỳ (${intervalDays} ngày / lần).` });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Không lưu được cấu hình.' });
    }
  };

  const handleManualBackupNow = async () => {
    if (busy) return;
    setNotice(null);
    try {
      if (!localFolder) {
        const chosen = await chooseAdminBackupDirectory();
        setLocalFolder(chosen);
        setPermissionGranted(true);
      }
      setBusy(true);
      const summary = await runFullAdminBackup({
        triggerMode: 'manual',
        includeStorage,
        askPermission: true,
        onProgress: setProgress,
      });
      setLastSummary(summary);
      setNotice({
        tone: 'ok',
        text: `Đã sao lưu thành công ${summary.tableCount} bảng (${formatVnNumber(summary.totalRows)} dòng) và ${summary.storageSaved} file bằng chứng vào "${summary.folderName}" (đủ cả định dạng Mở CSV/JSON + Đóng SQL)!`,
      });
      await reloadAll();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Sao lưu thất bại.' });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleInspectFolder = async () => {
    setNotice(null);
    setRestoreReports(null);
    try {
      const pkg = await pickAndInspectBackupFolder();
      setInspectedPkg(pkg);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Không đọc được thư mục sao lưu.' });
    }
  };

  const handleRunRestore = async () => {
    if (!inspectedPkg || restoring) return;
    if (confirmWord.trim() !== 'RESTORE') {
      setNotice({ tone: 'warn', text: 'Vui lòng gõ đúng chữ RESTORE vào ô xác nhận trước khi nạp dữ liệu.' });
      return;
    }
    setRestoring(true);
    setNotice(null);
    setRestoreReports(null);
    try {
      const res = await restoreBackupToTargetSupabase({
        pkg: inspectedPkg,
        targetUrl,
        targetServiceRoleKey: targetServiceKey,
        includeStorage: restoreStorage,
        onProgress: setRestoreStatus,
      });
      setRestoreReports(res.tableReports);
      const errCount = res.tableReports.filter((r) => r.status === 'error').length;
      setNotice({
        tone: errCount === 0 ? 'ok' : 'warn',
        text: errCount === 0
          ? `Tái nạp hoàn tất! Đã nạp ${res.tableReports.filter((r) => r.status === 'ok').length} bảng và ${res.storageUploaded} file Storage lên Supabase đích.`
          : `Đã nạp xong với ${errCount} bảng gặp lỗi (hãy kiểm tra đã chạy các file .sql dựng bảng trên project đích chưa).`,
      });
      setConfirmWord('');
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Khôi phục dữ liệu thất bại.' });
    } finally {
      setRestoring(false);
      setRestoreStatus('');
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Cảnh báo nếu chưa chạy SQL kích hoạt RPC toàn bộ bảng */}
      {catalog && !catalog.rpcInstalled && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
          <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={20} />
          <div className="text-sm text-amber-900 space-y-1">
            <p className="font-semibold">Chưa kích hoạt RPC sao lưu toàn quyền trên Supabase</p>
            <p>
              Hãy chạy file <code className="px-1.5 py-0.5 bg-white rounded border">supabase-admin-backup-migration.sql</code> trong
              Supabase SQL Editor để Quản trị viên lấy được <strong>đầy đủ 100% các bảng có khóa RLS</strong> (bao gồm sổ BHXH, công nợ, cổng quản lý và danh sách ảnh Storage).
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm font-medium ${
            notice.tone === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.tone === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 1. Máy sao lưu cố định & Hẹn giờ 3 tháng/lần */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div className="flex items-center gap-2.5">
            <MonitorCheck className="text-indigo-600" size={22} />
            <div>
              <h2 className="text-lg font-bold text-gray-800">Máy sao lưu chính & Lịch định kỳ (3 tháng/lần)</h2>
              <p className="text-xs text-gray-500">
                Toàn bộ dữ liệu Supabase (gói Free) được sao lưu về máy Windows do Quản trị viên chỉ định ở cả 2 định dạng Mở & Đóng.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void reloadAll()}
            disabled={loadingCatalog || busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loadingCatalog ? 'animate-spin' : ''} /> Làm mới
          </button>
        </div>

        {/* Thẻ trạng thái nhanh */}
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="rounded-xl border bg-slate-50 p-3.5">
            <p className="text-xs text-gray-500">Máy sao lưu được chỉ định</p>
            <p className="text-sm font-bold text-gray-900 mt-1">
              {catalog?.config.designated_machine_label || 'Chưa chỉ định máy cố định'}
            </p>
            <p className="text-xs mt-1 font-medium">
              {isThisMachineDesignated ? (
                <span className="text-emerald-700">✓ Chính là máy Windows này ({localFolder || 'Chưa chọn thư mục'})</span>
              ) : catalog?.config.designated_machine_id ? (
                <span className="text-amber-700">Thiết bị hiện tại là máy khác</span>
              ) : (
                <span className="text-gray-500">Bấm nút bên dưới để gán máy này</span>
              )}
            </p>
          </div>

          <div className="rounded-xl border bg-slate-50 p-3.5">
            <p className="text-xs text-gray-500">Lần sao lưu gần nhất</p>
            <p className="text-sm font-bold text-gray-900 mt-1">
              {formatDateTimeVN(catalog?.config.last_backup_at)}
            </p>
            <p className="text-xs text-gray-600 mt-1 truncate">
              {catalog?.config.last_backup_summary?.folder_name
                ? `Gói: ${catalog.config.last_backup_summary.folder_name}`
                : 'Chưa có bản ghi'}
            </p>
          </div>

          <div className={`rounded-xl border p-3.5 ${dueStatus.isDue ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'}`}>
            <p className="text-xs text-gray-600 flex items-center gap-1">
              <CalendarClock size={13} /> Kỳ sao lưu tiếp theo
            </p>
            <p className={`text-sm font-bold mt-1 ${dueStatus.isDue ? 'text-amber-900' : 'text-emerald-900'}`}>
              {dueStatus.isDue ? 'Đã đến kỳ sao lưu!' : dueStatus.nextDateText}
            </p>
            <p className="text-xs mt-1 text-gray-700">
              {dueStatus.isDue
                ? 'Hãy bấm "Sao lưu toàn bộ ngay" bên dưới'
                : `Còn ${dueStatus.daysRemaining} ngày (chu kỳ ${catalog?.config.interval_days || 90} ngày)`}
            </p>
          </div>
        </div>

        {/* Thiết lập máy & chu kỳ */}
        <div className="grid sm:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Tên nhận diện máy Windows này</label>
            <input
              value={machineLabel}
              onChange={(e) => setMachineLabelState(e.target.value)}
              placeholder="VD: Máy Admin - Văn phòng Cần Thơ"
              className="w-full px-3 py-2 border rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Chu kỳ sao lưu định kỳ (ngày)</label>
            <select
              value={intervalDays}
              onChange={(e) => setIntervalDays(Number(e.target.value))}
              className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
            >
              <option value={90}>90 ngày (3 tháng / lần — Khuyên dùng)</option>
              <option value={60}>60 ngày (2 tháng / lần)</option>
              <option value={30}>30 ngày (1 tháng / lần)</option>
              <option value={14}>14 ngày (2 tuần / lần)</option>
              <option value={7}>7 ngày (Hàng tuần)</option>
            </select>
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoEnabled}
                onChange={(e) => setAutoEnabled(e.target.checked)}
                className="rounded text-indigo-600"
              />
              Tự động sao lưu khi máy chính đến hạn
            </label>
            <button
              type="button"
              onClick={() => void handleSaveScheduleConfig()}
              disabled={busy}
              className="px-3 py-2 text-xs font-semibold border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
            >
              Lưu chu kỳ hẹn giờ
            </button>
          </div>
        </div>

        {/* Hành động chọn thư mục & sao lưu ngay */}
        <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold text-gray-800">
                Thư mục nhận sao lưu trên máy này:{' '}
                <span className="text-indigo-700 font-mono">{localFolder || 'Chưa chọn thư mục'}</span>
              </p>
              <p className="text-xs text-gray-600 mt-0.5">
                Quy mô hiện tại: <strong>{catalog?.tables.length || 0} bảng</strong> (~{formatVnNumber(totalCatalogRows)} dòng) &{' '}
                <strong>{catalog?.storageObjects.length || 0} file ảnh bằng chứng</strong>.
                {localFolder && !permissionGranted && ' (Trình duyệt sẽ hỏi quyền ghi khi bấm Sao lưu)'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeStorage}
                onChange={(e) => setIncludeStorage(e.target.checked)}
                className="rounded text-indigo-600"
              />
              Tải kèm toàn bộ ảnh bằng chứng
            </label>
          </div>

          {progress && (
            <div className="rounded-lg bg-white border border-indigo-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-800">
                <span>{progress.message}</span>
                <span>{progress.total > 0 ? `${Math.round((progress.current / progress.total) * 100)}%` : ''}</span>
              </div>
              <div className="w-full h-2 bg-indigo-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 50}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleDesignateThisMachine()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg text-sm font-semibold text-gray-800 disabled:opacity-50"
            >
              <FolderOpen size={17} className="text-amber-600" />
              {isThisMachineDesignated ? 'Đổi thư mục trên máy chính' : 'Chỉ định máy này & Chọn thư mục'}
            </button>

            <button
              type="button"
              onClick={() => void handleManualBackupNow()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm disabled:opacity-50"
            >
              <HardDriveDownload size={18} />
              {busy ? 'Đang sao lưu toàn hệ thống…' : 'Sao lưu toàn bộ ngay (Mở + Đóng)'}
            </button>
          </div>

          {lastSummary && (
            <p className="text-xs text-emerald-800 font-medium flex items-center gap-1.5">
              <CheckCircle2 size={14} /> Đã tạo gói <code>{lastSummary.folderName}</code> gồm{' '}
              <code>open/csv/*.csv</code>, <code>open/json/*.json</code>, <code>open/schema.json</code>,{' '}
              <code>closed/data-upsert.sql</code>, <code>closed/snapshot.taskflow.json</code> và <code>manifest.json</code>.
            </p>
          )}
        </div>
      </div>

      {/* 2. Chế độ chạy ngầm bằng Windows Task Scheduler (không cần mở trình duyệt) */}
      <details className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <summary className="cursor-pointer font-bold text-gray-800 flex items-center gap-2 text-sm">
          <Terminal size={18} className="text-slate-700" />
          Thiết lập Windows Task Scheduler chạy ngầm 3 tháng/lần (kèm pg_dump schema.sql + auth.users + nén mã hóa .7z)
        </summary>
        <div className="mt-3 text-xs text-gray-700 space-y-2 leading-relaxed border-t pt-3">
          <p>
            Ngoài việc sao lưu trên trình duyệt ở trên, bộ công cụ PowerShell trong thư mục{' '}
            <code className="px-1.5 py-0.5 bg-gray-100 rounded">scripts\backup\</code> giúp máy Windows tự chạy ngầm định kỳ{' '}
            <strong>90 ngày (3 tháng/lần)</strong> ngay cả khi không mở trình duyệt, lấy được cả <strong>mật khẩu băm đăng nhập (auth.users)</strong> và nén mã hóa AES-256 (<code>.7z</code>):
          </p>
          <pre className="bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto font-mono text-[11px]">
{`# 1) Cài PostgreSQL 17 client & 7-Zip (chỉ chạy 1 lần trên máy Windows quản trị)
winget install PostgreSQL.PostgreSQL.17
winget install 7zip.7zip

# 2) Copy scripts\\backup\\.env.backup.example thành scripts\\backup\\.env.backup rồi điền chuỗi kết nối
# 3) Đăng ký lịch hẹn giờ tự động 3 tháng/lần & chạy thử bản đầu tiên:
powershell -ExecutionPolicy Bypass -File .\\scripts\\backup\\schedule-task.ps1 -RunNow`}
          </pre>
          <p className="text-gray-500">
            Xem hướng dẫn chi tiết từng trường hợp chuyển sang Supabase mới, PostgreSQL thuần hoặc MySQL/SQL Server tại{' '}
            <code>scripts/backup/README.md</code>.
          </p>
        </div>
      </details>

      {/* 3. Khôi phục / Tái nạp lên tài khoản Supabase mới */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b pb-3">
          <RotateCcw className="text-emerald-600" size={20} />
          <div>
            <h2 className="text-lg font-bold text-gray-800">Tái nạp (Khôi phục) lên tài khoản Supabase khác</h2>
            <p className="text-xs text-gray-500">
              Chọn thư mục <code>TaskFlow_Backup_...</code> trên máy để kiểm tra tính toàn vẹn hoặc đẩy thẳng toàn bộ dữ liệu + ảnh bằng chứng lên một project Supabase mới.
              (Nếu chuyển sang MySQL / SQL Server / SQLite: mở thư mục <code>open/schema.json</code> + <code>open/csv/*.csv</code>).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleInspectFolder()}
            disabled={restoring}
            className="inline-flex items-center gap-2 px-4 py-2 border rounded-lg text-sm font-semibold hover:bg-gray-50"
          >
            <FolderOpen size={16} className="text-emerald-600" /> Chọn thư mục bản sao lưu để kiểm tra
          </button>
          {inspectedPkg && (
            <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
              Gói: {inspectedPkg.folderName} • {inspectedPkg.tables.length} bảng • {inspectedPkg.storageFiles.length} file Storage • Tạo lúc{' '}
              {formatDateTimeVN(inspectedPkg.createdAt)}
            </span>
          )}
        </div>

        {inspectedPkg && (
          <div className="rounded-xl border bg-slate-50 p-4 space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`px-2.5 py-1 rounded-full border font-semibold ${inspectedPkg.hasClosedSql ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-gray-100 text-gray-500'}`}>
                Định dạng Đóng SQL: {inspectedPkg.hasClosedSql ? 'Có' : 'Không'}
              </span>
              <span className={`px-2.5 py-1 rounded-full border font-semibold ${inspectedPkg.hasSnapshotJson ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-gray-100 text-gray-500'}`}>
                Gói Snapshot JSON: {inspectedPkg.hasSnapshotJson ? 'Có' : 'Không'}
              </span>
              <span className={`px-2.5 py-1 rounded-full border font-semibold ${inspectedPkg.hasOpenCsv ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500'}`}>
                Định dạng Mở CSV: {inspectedPkg.hasOpenCsv ? 'Có' : 'Không'}
              </span>
              <span className={`px-2.5 py-1 rounded-full border font-semibold ${inspectedPkg.hasOpenJson ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500'}`}>
                Định dạng Mở JSON: {inspectedPkg.hasOpenJson ? 'Có' : 'Không'}
              </span>
            </div>

            <p className="text-xs text-gray-600">
              <strong>Lưu ý trước khi nạp lên Supabase mới:</strong> Trên project Supabase đích, hãy chạy trước các file dựng bảng{' '}
              <code>.sql</code> trong thư mục gốc dự án (hoặc dùng <code>scripts\backup\restore.ps1</code> nếu muốn tự động dựng cả bảng lẫn tài khoản <code>auth.users</code>).
            </p>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Project URL của Supabase đích</label>
                <input
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://new-project-ref.supabase.co"
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Service Role Key (secret) của Supabase đích</label>
                <input
                  type="password"
                  value={targetServiceKey}
                  onChange={(e) => setTargetServiceKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreStorage}
                  onChange={(e) => setRestoreStorage(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                Tải lại toàn bộ {inspectedPkg.storageFiles.length} ảnh bằng chứng lên Storage đích
              </label>

              <div className="flex items-center gap-2">
                <input
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder="Gõ RESTORE để xác nhận"
                  className="px-3 py-2 border rounded-lg text-xs font-mono bg-white w-44"
                />
                <button
                  type="button"
                  disabled={restoring || !targetUrl.trim() || !targetServiceKey.trim()}
                  onClick={() => void handleRunRestore()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  <ShieldCheck size={16} />
                  {restoring ? 'Đang tái nạp…' : 'Bắt đầu tái nạp'}
                </button>
              </div>
            </div>

            {restoreStatus && <p className="text-xs font-semibold text-emerald-700">{restoreStatus}</p>}

            {restoreReports && (
              <div className="max-h-56 overflow-y-auto border rounded-lg bg-white divide-y text-xs">
                {restoreReports.map((r) => (
                  <div key={r.table} className="flex items-center justify-between px-3 py-1.5">
                    <span className="font-mono font-medium text-gray-800">{r.table}</span>
                    <span
                      className={
                        r.status === 'ok'
                          ? 'text-emerald-700 font-semibold'
                          : r.status === 'skipped'
                          ? 'text-gray-400'
                          : 'text-rose-700 font-semibold'
                      }
                    >
                      {r.status === 'ok'
                        ? `✓ ${r.restoredRows}/${r.expectedRows} dòng`
                        : r.status === 'skipped'
                        ? '0 dòng (bỏ qua)'
                        : `Lỗi: ${r.error}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Danh mục bảng & Nhật ký sao lưu gần đây */}
      {catalog && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <Database size={16} className="text-blue-600" />
              Thứ tự bảng trong gói sao lưu ({catalog.tables.length} bảng)
            </h3>
            <div className="max-h-64 overflow-y-auto divide-y border rounded-lg text-xs">
              {catalog.tables.map((t, i) => (
                <div key={t.name} className="flex items-center justify-between px-3 py-2">
                  <span className="font-mono text-gray-800">
                    <span className="text-gray-400 mr-2">{i + 1}.</span>
                    {t.name}
                  </span>
                  <span className="font-semibold text-gray-600 tabular-nums">{formatVnNumber(t.rows)} dòng</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <CalendarClock size={16} className="text-indigo-600" />
              Nhật ký sao lưu gần đây
            </h3>
            {catalog.recentLogs.length === 0 ? (
              <p className="text-xs text-gray-500 italic py-6 text-center">Chưa có lịch sử sao lưu nào được ghi nhận.</p>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y border rounded-lg text-xs">
                {catalog.recentLogs.map((log) => (
                  <div key={log.id} className="px-3 py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between font-semibold text-gray-800">
                      <span>{log.folder_name || 'Gói sao lưu'}</span>
                      <span className="text-gray-500 font-normal">{formatDateTimeVN(log.created_at)}</span>
                    </div>
                    <p className="text-gray-600">
                      Máy: {log.machine_label || '-'} • {log.table_count} bảng ({formatVnNumber(Number(log.total_rows || 0))} dòng) •{' '}
                      {log.storage_files} file ảnh • {log.trigger_mode === 'scheduled_auto' ? 'Tự động định kỳ' : 'Thủ công'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
