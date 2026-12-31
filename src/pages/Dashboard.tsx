import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Building2,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  FileCheck,
  History,
  Minus,
  Pencil,
  PlusCircle,
  Search,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { readCachedProfile } from '../lib/profile';
import type { UserProfile } from '../lib/profile';
import { fileToDataUrl, uploadTaskProofSafe } from '../lib/proofStorage';
import { localDateKey } from '../lib/date';
import {
  batchCompleteTasks,
  hasTaskProof,
  requiresBhxhProofToComplete,
  updateTaskWithLog,
} from '../lib/taskUpdates';
import { TaskEditModal } from '../components/tasks/TaskEditModal';
import { TaskHistoryCard } from '../components/tasks/TaskHistoryCard';
import { WorkNoteEditor, WorkNoteView } from '../components/WorkNote';
import { hasWorkNote, prependWorkNote, workNoteSummary } from '../lib/workNotes';
import { TaskProofViewer } from '../components/tasks/TaskProofViewer';
import { groupTasksByClient } from '../lib/taskGrouping';
import { SupportClientCredentials } from '../components/tasks/SupportClientCredentials';
import { RecurringTaskBadge } from '../components/tasks/RecurringTaskBadge';
import { PaymentFollowupReminder } from '../components/PaymentFollowupReminder';
import { dispatchMascotCelebrate, dispatchMascotStats } from '../lib/mascot';
import { formatVnNumber } from '../lib/numberFormat';
import { matchesClientSearch } from '../lib/clientSearch';

const TASK_LIST_COLUMNS =
  'id,type,client_id,user_id,content,notes,contact_person,status,is_urgent,task_category,action_type,dossier_code,dossier_progress,info_pending,info_provided,supported_user_name,resolution_note,proof_file,paid_months,recurring_template_id,recurring_for,created_at,completed_at';

type WorkspaceTab = 'pending' | 'dossiers' | 'history';

const DOMAIN_FILTER_OPTIONS = [
  ['all', 'Tất cả nghiệp vụ'],
  ['ke_toan', 'Kế toán'],
  ['bhxh', 'BHXH'],
  ['nop_ho_so', 'Setup / GPKD'],
  ['ra_soat', 'Rà soát'],
  ['dau_tu', 'Đầu tư'],
  ['khac', 'Khác'],
] as const;

function domainBadge(actionType?: string) {
  switch (actionType) {
    case 'ke_toan':
      return <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold px-2 py-0.5 rounded-md">Kế toán</span>;
    case 'bhxh':
      return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold px-2 py-0.5 rounded-md">BHXH</span>;
    case 'nop_ho_so':
    case 'setup':
      return <span className="bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold px-2 py-0.5 rounded-md">Setup / GPKD</span>;
    case 'ra_soat':
      return <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold px-2 py-0.5 rounded-md">Rà soát</span>;
    case 'dau_tu':
      return <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold px-2 py-0.5 rounded-md">Đầu tư</span>;
    default:
      return null;
  }
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [recurringError, setRecurringError] = useState('');
  const [historyLimit, setHistoryLimit] = useState(30);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  const fetchingTasks = useRef(false);
  const lastFetchedAt = useRef(0);

  // Tab chính tinh gọn (thay vì xếp chồng trang dài + popup drawer ẩn)
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('pending');

  // Bộ lọc nhanh cho tab Đang thực hiện & Hồ sơ cần kiểm tra
  const [activeSearch, setActiveSearch] = useState('');
  const [activeDomain, setActiveDomain] = useState<string>('all');
  const [onlyUrgent, setOnlyUrgent] = useState(false);

  // Chọn & Hoàn thành đồng loạt (1 công ty hoặc nhiều công ty)
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  // Modal xử lý đơn lẻ (Hoàn thành / Thất bại)
  const [activeTask, setActiveTask] = useState<any | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'completed' | 'failed'>('completed');
  const [resolveOrigin, setResolveOrigin] = useState<'normal_task' | 'dossier_drawer'>('normal_task');
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolutionNoteBusy, setResolutionNoteBusy] = useState(false);
  const [progressNoteBusy, setProgressNoteBusy] = useState(false);
  const [dossierCode, setDossierCode] = useState('');
  const [proofImage, setProofImage] = useState<string>('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofFileName, setProofFileName] = useState<string>('');
  const [proofTask, setProofTask] = useState<any | null>(null);

  // Modal hỏi làm lại hồ sơ thất bại & cập nhật tiến độ
  const [failedRetryTask, setFailedRetryTask] = useState<any | null>(null);
  const [dossierModalTask, setDossierModalTask] = useState<any | null>(null);
  const [progressInput, setProgressInput] = useState('');
  const [editingTask, setEditingTask] = useState<any | null>(null);

  // Bộ lọc tab Lịch sử
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'completed' | 'failed'>('all');
  const [filterClient, setFilterClient] = useState('');
  const [filterDate, setFilterDate] = useState('');

  const fetchTasks = useCallback(async (force = false, nextHistoryLimit?: number) => {
    if (fetchingTasks.current) return;
    const now = Date.now();
    if (!force && now - lastFetchedAt.current < 180000) return;
    fetchingTasks.current = true;
    const limitToUse = nextHistoryLimit ?? historyLimit;
    try {
      const current = readCachedProfile();
      const identities = [current.id, current.fullName].filter((v): v is string => Boolean(v && v.trim()));

      if (current.id) {
        const syncKey = `taskflow_recurring_sync_${current.id}_${localDateKey()}`;
        if (!sessionStorage.getItem(syncKey)) {
          const synced = await supabase.rpc('sync_my_recurring_tasks', { p_staff_id: current.id });
          if (!synced.error || synced.error.code === 'PGRST202') {
            sessionStorage.setItem(syncKey, '1');
          }
          setRecurringError(
            synced.data?.failed_count || (synced.error && synced.error.code !== 'PGRST202')
              ? 'Có lịch định kỳ chưa tạo được việc. Mở mục Việc định kỳ để kiểm tra.'
              : '',
          );
        }
      }

      const activeQuery = supabase
        .from('tasks')
        .select(`${TASK_LIST_COLUMNS}, clients(*)`)
        .in('status', ['received', 'in_progress'])
        .order('created_at', { ascending: false });

      const historyQuery = supabase
        .from('tasks')
        .select(`${TASK_LIST_COLUMNS}, clients(name, tax_code)`)
        .in('status', ['completed', 'failed'])
        .order('completed_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .range(0, limitToUse);

      if (identities.length > 0) {
        activeQuery.in('user_id', identities);
        historyQuery.in('user_id', identities);
      }

      const [activeRes, historyRes] = await Promise.all([activeQuery, historyQuery]);
      if (activeRes.error) throw activeRes.error;
      if (historyRes.error) throw historyRes.error;

      const histRows = historyRes.data || [];
      setHasMoreHistory(histRows.length > limitToUse);
      const merged = [...(activeRes.data || []), ...histRows.slice(0, limitToUse)];
      setTasks(merged);
      lastFetchedAt.current = Date.now();
    } catch (err) {
      console.error(err);
    } finally {
      fetchingTasks.current = false;
      setLoading(false);
      setLoadingMoreHistory(false);
    }
  }, [historyLimit]);

  useEffect(() => {
    const current = readCachedProfile();
    setProfile(current.fullName ? current : null);
    void fetchTasks(true);
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchedAt.current >= 900000) {
        void fetchTasks(false);
      }
    };
    document.addEventListener('visibilitychange', refreshIfStale);
    return () => document.removeEventListener('visibilitychange', refreshIfStale);
  }, [fetchTasks]);

  const loadMoreHistory = () => {
    const next = historyLimit + 60;
    setHistoryLimit(next);
    setLoadingMoreHistory(true);
    void fetchTasks(true, next);
  };

  const myTasks = useMemo(() => {
    if (!profile) return tasks;
    return tasks.filter((t) => t.user_id === profile.id || t.user_id === profile.fullName);
  }, [tasks, profile]);

  const isFilingTask = (t: any) => {
    if (!t) return false;
    return (
      Boolean(t.dossier_code && t.dossier_code.trim()) ||
      t.action_type === 'bhxh' ||
      t.action_type === 'nop_ho_so' ||
      t.action_type === 'setup' ||
      t.action_type === 'dau_tu'
    );
  };

  const isDossierTask = (t: any) => Boolean(t.dossier_code && t.dossier_code.trim());

  const pendingTasks = useMemo(
    () => myTasks.filter((t) => (t.status === 'received' || t.status === 'in_progress') && !isDossierTask(t)),
    [myTasks],
  );
  const pendingDossiers = useMemo(
    () => myTasks.filter((t) => (t.status === 'received' || t.status === 'in_progress') && isDossierTask(t)),
    [myTasks],
  );
  const allOpenTasks = useMemo(() => [...pendingTasks, ...pendingDossiers], [pendingTasks, pendingDossiers]);
  const urgentTasks = useMemo(() => allOpenTasks.filter((t) => t.is_urgent), [allOpenTasks]);
  const completedTasks = useMemo(() => myTasks.filter((t) => t.status === 'completed'), [myTasks]);
  const failedTasks = useMemo(() => myTasks.filter((t) => t.status === 'failed'), [myTasks]);

  // Giữ selectedTaskIds luôn sạch (chỉ giữ những việc còn đang mở)
  useEffect(() => {
    const openSet = new Set(allOpenTasks.map((t) => String(t.id)));
    setSelectedTaskIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (openSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [allOpenTasks]);

  useEffect(() => {
    const todayKey = localDateKey();
    const completedTodayCount = completedTasks.filter((t) => {
      const completedDate = t.completed_at ? localDateKey(new Date(t.completed_at)) : '';
      return completedDate === todayKey;
    }).length;
    dispatchMascotStats({
      pendingCount: pendingTasks.length,
      urgentCount: urgentTasks.length,
      completedTodayCount,
    });
  }, [pendingTasks.length, urgentTasks.length, completedTasks.length]);

  // Lọc danh sách theo từ khóa, nghiệp vụ, việc gấp cho tab hiện tại
  const filterOpenList = useCallback(
    (list: any[]) =>
      list.filter((t) => {
        if (onlyUrgent && !t.is_urgent) return false;
        if (activeDomain !== 'all') {
          if (activeDomain === 'nop_ho_so') {
            if (t.action_type !== 'nop_ho_so' && t.action_type !== 'setup') return false;
          } else if (t.action_type !== activeDomain) {
            return false;
          }
        }
        if (activeSearch.trim()) {
          const haystack = `${t.clients?.name || ''} ${t.clients?.tax_code || ''} ${t.content || ''} ${t.dossier_code || ''}`;
          if (!matchesClientSearch(haystack, activeSearch)) return false;
        }
        return true;
      }),
    [onlyUrgent, activeDomain, activeSearch],
  );

  const visiblePendingTasks = useMemo(() => filterOpenList(pendingTasks), [filterOpenList, pendingTasks]);
  const visibleDossierTasks = useMemo(() => filterOpenList(pendingDossiers), [filterOpenList, pendingDossiers]);

  const historyTasks = useMemo(
    () => myTasks.filter((t) => t.status === 'completed' || t.status === 'failed'),
    [myTasks],
  );

  const filteredHistory = useMemo(
    () =>
      historyTasks.filter((t) => {
        if (historyStatusFilter !== 'all' && t.status !== historyStatusFilter) return false;
        if (filterClient && !matchesClientSearch(`${t.clients?.name || ''} ${t.clients?.tax_code || ''} ${t.content || ''}`, filterClient)) {
          return false;
        }
        if (filterDate) {
          const taskDate = (t.completed_at || t.created_at || '').split('T')[0];
          if (taskDate !== filterDate) return false;
        }
        return true;
      }),
    [historyTasks, historyStatusFilter, filterClient, filterDate],
  );

  // Accordion theo khách hàng
  const [expandedPendingClients, setExpandedPendingClients] = useState<Record<string, boolean>>({});
  const [expandedDossierClients, setExpandedDossierClients] = useState<Record<string, boolean>>({});
  const [expandedHistoryClients, setExpandedHistoryClients] = useState<Record<string, boolean>>({});

  const groupedPendingTasks = useMemo(() => groupTasksByClient(visiblePendingTasks), [visiblePendingTasks]);
  const groupedDossierTasks = useMemo(() => groupTasksByClient(visibleDossierTasks), [visibleDossierTasks]);
  const groupedHistoryTasks = useMemo(() => groupTasksByClient(filteredHistory), [filteredHistory]);

  const toggleGroupExpand = (tab: WorkspaceTab, clientId: string) => {
    const setter =
      tab === 'pending'
        ? setExpandedPendingClients
        : tab === 'dossiers'
          ? setExpandedDossierClients
          : setExpandedHistoryClients;
    setter((prev) => ({ ...prev, [clientId]: !prev[clientId] }));
  };

  const toggleAllGroups = (tab: WorkspaceTab, open: boolean) => {
    const groups =
      tab === 'pending' ? groupedPendingTasks : tab === 'dossiers' ? groupedDossierTasks : groupedHistoryTasks;
    const next: Record<string, boolean> = {};
    groups.forEach((g) => {
      next[g.clientId] = open;
    });
    if (tab === 'pending') setExpandedPendingClients(next);
    else if (tab === 'dossiers') setExpandedDossierClients(next);
    else setExpandedHistoryClients(next);
  };

  // === LOGIC CHỌN & HOÀN THÀNH ĐỒNG LOẠT ===
  const currentTabVisibleTasks = workspaceTab === 'dossiers' ? visibleDossierTasks : visiblePendingTasks;
  const eligibleInCurrentTab = useMemo(
    () => currentTabVisibleTasks.filter((t) => !requiresBhxhProofToComplete(t)),
    [currentTabVisibleTasks],
  );
  const allEligibleSelectedInTab =
    eligibleInCurrentTab.length > 0 && eligibleInCurrentTab.every((t) => selectedTaskIds.has(String(t.id)));
  const someSelectedInTab = eligibleInCurrentTab.some((t) => selectedTaskIds.has(String(t.id)));

  const selectedTasksList = useMemo(
    () => allOpenTasks.filter((t) => selectedTaskIds.has(String(t.id)) && !requiresBhxhProofToComplete(t)),
    [allOpenTasks, selectedTaskIds],
  );
  const selectedCompanyCount = useMemo(() => {
    const clientSet = new Set(selectedTasksList.map((t) => String(t.client_id || 'internal')));
    return clientSet.size;
  }, [selectedTasksList]);

  const toggleSelectTask = (task: any) => {
    if (requiresBhxhProofToComplete(task)) return;
    const id = String(task.id);
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectCompany = (companyTasks: any[]) => {
    const eligible = companyTasks.filter((t) => !requiresBhxhProofToComplete(t));
    if (eligible.length === 0) return;
    const allChecked = eligible.every((t) => selectedTaskIds.has(String(t.id)));
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      eligible.forEach((t) => {
        if (allChecked) next.delete(String(t.id));
        else next.add(String(t.id));
      });
      return next;
    });
  };

  const toggleSelectAllInTab = () => {
    if (eligibleInCurrentTab.length === 0) return;
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      eligibleInCurrentTab.forEach((t) => {
        if (allEligibleSelectedInTab) next.delete(String(t.id));
        else next.add(String(t.id));
      });
      return next;
    });
  };

  const executeBulkComplete = async (targetTasks: any[], customNote = '') => {
    if (bulkBusy || targetTasks.length === 0) return;
    const eligible = targetTasks.filter((t) => !requiresBhxhProofToComplete(t));
    const skipped = targetTasks.length - eligible.length;

    if (eligible.length === 0) {
      setBulkNotice({
        tone: 'warn',
        text: 'Hồ sơ BHXH bắt buộc phải có hình chụp bằng chứng trước khi hoàn thành. Hãy bấm "Hoàn thành (Cần ảnh)" trên hồ sơ đó để dán ảnh kết quả.',
      });
      return;
    }

    setBulkBusy(true);
    setBulkNotice(null);
    try {
      const res = await batchCompleteTasks(targetTasks, profile, customNote);
      const doneSet = new Set(res.completedIds);
      setSelectedTaskIds((prev) => {
        const next = new Set(prev);
        doneSet.forEach((id) => next.delete(id));
        return next;
      });
      setBulkNote('');
      await fetchTasks(true);

      if (res.completedCount > 0) {
        dispatchMascotCelebrate(`Hoàn thành ${formatVnNumber(res.completedCount)} công việc`);
      }

      const clientSet = new Set(eligible.map((t) => String(t.client_id || 'internal')));
      const totalSkipped = Math.max(skipped, res.skippedBhxhCount);
      setBulkNotice({
        tone: totalSkipped > 0 ? 'warn' : 'ok',
        text:
          `Đã hoàn thành đồng loạt ${formatVnNumber(res.completedCount)} công việc (${formatVnNumber(clientSet.size)} công ty). ` +
          (totalSkipped > 0
            ? `Đã giữ lại ${formatVnNumber(totalSkipped)} hồ sơ BHXH vì bắt buộc phải đính kèm hình chụp bằng chứng. `
            : 'Bạn có thể bổ sung ghi chú hoặc ảnh bằng chứng bất kỳ lúc nào ở tab Lịch sử.'),
      });
    } catch (err: any) {
      console.error(err);
      setBulkNotice({
        tone: 'error',
        text: 'Lỗi hoàn thành đồng loạt: ' + (err?.message || 'Vui lòng thử lại.'),
      });
    } finally {
      setBulkBusy(false);
    }
  };

  // === XỬ LÝ ĐƠN LẺ ===
  const openResolveModal = (
    task: any,
    status: 'completed' | 'failed',
    origin: 'normal_task' | 'dossier_drawer' = 'normal_task',
  ) => {
    setActiveTask(task);
    setResolveStatus(status);
    setResolveOrigin(origin);
    setResolutionNote(task.resolution_note || '');
    setDossierCode(task.dossier_code || '');
    setProofImage(task.proof_image || '');
    setProofFile(null);
    setProofFileName('');
  };

  const openProof = (task: any) => setProofTask(task);

  const generateProofFileName = (task: any, customCode?: string) => {
    const today = localDateKey();
    const tax = task?.clients?.tax_code || 'MST';
    const suffix = customCode?.trim() || task?.dossier_code || 'ChungTu';
    return `${today}-${tax}-${suffix}.png`;
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, task: any) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setProofImage(reader.result as string);
        const fileName = generateProofFileName(task, dossierCode);
        setProofFileName(fileName);
        setProofFile(new File([file], fileName, { type: file.type || 'image/png' }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleResolveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask || resolutionNoteBusy) return;

    if (resolveStatus === 'failed' && !hasWorkNote(resolutionNote)) {
      alert('Vui lòng điền ghi chú / lý do thất bại!');
      return;
    }

    const isDossier = isDossierTask(activeTask);
    const isFromDrawer = resolveOrigin === 'dossier_drawer';
    const enteredDossierCode = dossierCode.trim();

    // Quy định hiện hành: Chỉ Hồ sơ BHXH (có mã hồ sơ / hoàn thành từ mục Hồ sơ cần kiểm tra) mới bắt buộc có hình chụp bằng chứng.
    // Các hồ sơ khác & việc thường cho phép hoàn thành trước và bổ sung bằng chứng sau.
    const isCompletingBhxhDossier =
      resolveStatus === 'completed' &&
      activeTask.action_type === 'bhxh' &&
      (isFromDrawer || isDossier);

    if (isCompletingBhxhDossier && !proofImage && !activeTask.proof_file && !proofFile) {
      alert('Hồ sơ BHXH bắt buộc phải chụp / dán kèm hình ảnh bằng chứng kết quả trước khi đánh dấu Hoàn thành!');
      return;
    }

    try {
      let newStatus: string = resolveStatus;
      let actionLog =
        resolveStatus === 'completed' ? 'Xác nhận hoàn thành công việc' : 'Xác nhận công việc thất bại';
      let isTransferringToDossier = false;

      if (!isFromDrawer && resolveStatus === 'completed' && enteredDossierCode && !isDossier) {
        newStatus = 'in_progress';
        isTransferringToDossier = true;
        actionLog = `Ghi nhận nộp hồ sơ (Mã HS: ${enteredDossierCode}) - Chuyển sang theo dõi tiến độ`;
      }

      const updates: any = {
        status: newStatus,
        resolution_note: resolutionNote.trim(),
        completed_at: newStatus === 'completed' ? new Date().toISOString() : null,
      };

      if (enteredDossierCode) {
        updates.dossier_code = enteredDossierCode;
        if (isTransferringToDossier) {
          updates.dossier_progress = prependWorkNote(
            resolutionNote,
            `Đã nộp hồ sơ (Mã: ${enteredDossierCode})`,
          );
        }
      }

      if (proofFile) {
        const uploadedPath = await uploadTaskProofSafe(proofFile);
        if (uploadedPath) {
          updates.proof_file = uploadedPath;
          updates.proof_image = null;
        } else {
          updates.proof_file = null;
          updates.proof_image = proofImage || (await fileToDataUrl(proofFile));
        }
      } else if (proofImage && proofImage === activeTask.proof_image) {
        updates.proof_image = proofImage;
      }

      await updateTaskWithLog(activeTask.id, updates, profile, actionLog);

      const finishedTask = {
        ...activeTask,
        resolution_note: resolutionNote,
        dossier_code: enteredDossierCode,
      };

      setActiveTask(null);
      setDossierModalTask(null);
      void fetchTasks(true);

      if (newStatus === 'completed') {
        dispatchMascotCelebrate(activeTask.content);
      }

      if (isTransferringToDossier) {
        setWorkspaceTab('dossiers');
        setBulkNotice({
          tone: 'ok',
          text: `Đã ghi nhận nộp hồ sơ (${enteredDossierCode}) và chuyển sang tab "Hồ sơ cần kiểm tra" để theo dõi tiến độ.`,
        });
      }

      if (resolveStatus === 'failed' && (isDossier || isFromDrawer)) {
        setFailedRetryTask(finishedTask);
      }
    } catch (err: any) {
      console.error(err);
      alert('Lỗi cập nhật công việc: ' + (err?.message || JSON.stringify(err)));
    }
  };

  const handleUpdateDossierProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossierModalTask || progressNoteBusy || !hasWorkNote(progressInput)) return;
    try {
      await updateTaskWithLog(
        dossierModalTask.id,
        {
          dossier_progress: progressInput,
          ...(dossierModalTask.status === 'received' ? { status: 'in_progress' } : {}),
        },
        profile,
        'Cập nhật tiến độ hồ sơ',
      );
      setDossierModalTask(null);
      setBulkNotice({ tone: 'ok', text: 'Đã cập nhật tiến độ hồ sơ.' });
      void fetchTasks(true);
    } catch (err) {
      console.error(err);
      alert('Lỗi cập nhật tiến độ hồ sơ');
    }
  };

  // Render danh sách nhóm công ty đang mở (dùng chung cho cả Tab Đang thực hiện & Tab Hồ sơ cần kiểm tra)
  const renderOpenTaskGroups = (mode: 'pending' | 'dossiers') => {
    const groups = mode === 'dossiers' ? groupedDossierTasks : groupedPendingTasks;
    const expandedMap = mode === 'dossiers' ? expandedDossierClients : expandedPendingClients;
    const origin = mode === 'dossiers' ? 'dossier_drawer' : 'normal_task';

    if (loading) {
      return <div className="p-8 text-center text-slate-500 text-sm">Đang tải danh sách công việc...</div>;
    }

    if (groups.length === 0) {
      return (
        <div className="p-10 text-center text-slate-500 text-sm">
          {activeSearch || activeDomain !== 'all' || onlyUrgent
            ? 'Không có công việc nào khớp bộ lọc hiện tại.'
            : mode === 'dossiers'
              ? 'Hiện không có hồ sơ điện tử nào đang chờ kiểm tra kết quả.'
              : 'Tuyệt vời! Không có công việc nào đang chờ xử lý.'}
        </div>
      );
    }

    return (
      <div className="divide-y divide-slate-100">
        {groups.map((group) => {
          const isExpanded = Boolean(expandedMap[group.clientId]);
          const eligibleInGroup = group.tasks.filter((t) => !requiresBhxhProofToComplete(t));
          const lockedBhxhCount = group.tasks.length - eligibleInGroup.length;
          const selectedInGroupCount = eligibleInGroup.filter((t) => selectedTaskIds.has(String(t.id))).length;
          const allGroupSelected = eligibleInGroup.length > 0 && selectedInGroupCount === eligibleInGroup.length;
          const partGroupSelected = selectedInGroupCount > 0 && !allGroupSelected;

          return (
            <div key={group.clientId} className="transition-colors">
              {/* Thanh tiêu đề Công ty gọn gàng + Checkbox cả công ty + Nút hoàn thành cả công ty */}
              <div
                onClick={() => toggleGroupExpand(mode, group.clientId)}
                className={`px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none transition ${
                  isExpanded
                    ? mode === 'dossiers'
                      ? 'bg-amber-50/70 border-b border-amber-100'
                      : 'bg-blue-50/55 border-b border-blue-100'
                    : 'hover:bg-slate-50/90 bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {/* Checkbox chọn đồng loạt công ty này */}
                  <button
                    type="button"
                    disabled={eligibleInGroup.length === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectCompany(group.tasks);
                    }}
                    title={
                      eligibleInGroup.length === 0
                        ? 'Hồ sơ BHXH bắt buộc đính kèm hình chụp bằng chứng trước khi hoàn thành'
                        : `Chọn tất cả ${eligibleInGroup.length} việc của ${group.clientName}`
                    }
                    aria-label={`Chọn công việc của ${group.clientName}`}
                    className={`w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition ${
                      eligibleInGroup.length === 0
                        ? 'border-slate-200 bg-slate-100 text-slate-300 cursor-not-allowed'
                        : allGroupSelected
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : partGroupSelected
                            ? 'bg-emerald-100 border-emerald-500 text-emerald-700'
                            : 'bg-white border-slate-300 hover:border-emerald-500'
                    }`}
                  >
                    {allGroupSelected ? <Check size={12} strokeWidth={3} /> : partGroupSelected ? <Minus size={12} strokeWidth={3} /> : null}
                  </button>

                  <div
                    className={`p-1 rounded-md transition ${
                      isExpanded
                        ? mode === 'dossiers'
                          ? 'bg-amber-600 text-white'
                          : 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </div>

                  <div className="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-slate-900 text-sm truncate max-w-full">
                      {group.clientName}
                    </h3>
                    {group.taxCode && (
                      <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200 shrink-0">
                        {group.taxCode}
                      </span>
                    )}
                    {group.hasUrgent && (
                      <span className="bg-red-100 text-red-700 text-[11px] font-bold px-2 py-0.2 rounded-full inline-flex items-center gap-1 border border-red-200 shrink-0">
                        <Bell size={10} /> GẤP
                      </span>
                    )}
                    {lockedBhxhCount > 0 && (
                      <span className="bg-amber-50 text-amber-800 text-[11px] font-medium px-2 py-0.2 rounded-md border border-amber-200 inline-flex items-center gap-1 shrink-0">
                        <Camera size={11} /> {formatVnNumber(lockedBhxhCount)} HS BHXH cần ảnh
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {eligibleInGroup.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void executeBulkComplete(group.tasks)}
                      title={`Hoàn thành ngay ${eligibleInGroup.length} công việc đủ điều kiện của công ty này (bổ sung ghi chú / bằng chứng sau)`}
                      className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 inline-flex items-center gap-1 transition disabled:opacity-50"
                    >
                      <CheckCheck size={13} />
                      <span className="hidden sm:inline">Hoàn thành cty</span>
                      <span className="tabular-nums">({formatVnNumber(eligibleInGroup.length)})</span>
                    </button>
                  )}
                  <span
                    onClick={() => toggleGroupExpand(mode, group.clientId)}
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums cursor-pointer ${
                      isExpanded
                        ? mode === 'dossiers'
                          ? 'bg-amber-600 text-white'
                          : 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {formatVnNumber(group.tasks.length)}
                  </span>
                </div>
              </div>

              {/* Danh sách đầu việc của công ty */}
              {isExpanded && (
                <ul className="divide-y divide-slate-100 bg-white">
                  {group.tasks.map((task) => {
                    const lockedBhxh = requiresBhxhProofToComplete(task);
                    const isChecked = selectedTaskIds.has(String(task.id));
                    const taskHasProof = hasTaskProof(task);

                    return (
                      <li
                        key={task.id}
                        className={`px-3.5 py-3 pl-7 sm:pl-10 flex flex-col gap-2.5 transition ${
                          isChecked ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={lockedBhxh}
                              onChange={() => toggleSelectTask(task)}
                              title={
                                lockedBhxh
                                  ? 'Hồ sơ BHXH bắt buộc phải đính kèm hình chụp bằng chứng kết quả'
                                  : 'Chọn để hoàn thành đồng loạt'
                              }
                              className="mt-1 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                            />

                            <div className="space-y-1 flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {task.is_urgent && (
                                  <span className="bg-red-100 text-red-700 text-[11px] font-bold px-2 py-0.2 rounded-md">
                                    GẤP
                                  </span>
                                )}
                                {task.dossier_code && (
                                  <span className="text-[11px] font-mono font-bold px-2 py-0.2 bg-blue-50 text-blue-800 border border-blue-200 rounded-md">
                                    Mã HS: {task.dossier_code}
                                  </span>
                                )}
                                <RecurringTaskBadge task={task} />
                                {task.task_category === 'support' && (
                                  <span className="bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-semibold px-2 py-0.2 rounded-md">
                                    Hỗ trợ: {task.supported_user_name || 'Đồng nghiệp'}
                                  </span>
                                )}
                                {domainBadge(task.action_type)}
                                {lockedBhxh && (
                                  <span className="bg-amber-50 text-amber-900 border border-amber-300 text-[11px] font-semibold px-2 py-0.2 rounded-md inline-flex items-center gap-1">
                                    <Camera size={11} /> Bắt buộc có ảnh bằng chứng
                                  </span>
                                )}
                                {taskHasProof && (
                                  <button
                                    type="button"
                                    onClick={() => openProof(task)}
                                    className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold px-2 py-0.2 rounded-md inline-flex items-center gap-1 hover:bg-emerald-100"
                                  >
                                    <Eye size={11} /> Đã có ảnh
                                  </button>
                                )}
                              </div>

                              <p className="text-sm text-slate-800 font-medium leading-snug break-words">
                                {task.content}
                              </p>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                {task.contact_person && (
                                  <span>
                                    Liên hệ: <strong className="text-slate-700">{task.contact_person}</strong>
                                  </span>
                                )}
                                {task.info_pending && (
                                  <span className="text-orange-600 font-medium">
                                    • Chờ bổ sung: {task.info_pending}
                                  </span>
                                )}
                                <span>• Tạo {new Date(task.created_at).toLocaleDateString('vi-VN')}</span>
                              </div>

                              {mode === 'dossiers' && (
                                <div className="mt-1.5 p-2 bg-amber-50/60 rounded-lg border border-amber-200/80 text-xs flex flex-wrap justify-between items-center gap-2">
                                  <div className="min-w-0 flex-1">
                                    <span className="text-slate-500">Tiến độ: </span>
                                    <span className="text-amber-900 font-medium">
                                      <WorkNoteView value={task.dossier_progress || 'Đang chờ kết quả cơ quan'} />
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDossierModalTask(task);
                                      setProgressInput(task.dossier_progress || '');
                                    }}
                                    className="text-xs text-blue-700 hover:underline font-semibold shrink-0"
                                  >
                                    Cập nhật tiến độ
                                  </button>
                                </div>
                              )}

                              {task.notes && (
                                <div className="text-xs text-slate-500 pt-0.5">
                                  <span className="font-semibold">Ghi chú: </span>
                                  <WorkNoteView value={task.notes} />
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 md:pl-0">
                            <button
                              type="button"
                              onClick={() => setEditingTask(task)}
                              className="px-2.5 py-1.5 bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition"
                            >
                              <Pencil size={12} /> Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => openResolveModal(task, 'completed', origin)}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition shadow-2xs"
                            >
                              {lockedBhxh ? <Camera size={13} /> : <Check size={13} />}
                              {lockedBhxh ? 'Hoàn thành (Cần ảnh)' : 'Hoàn thành'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openResolveModal(task, 'failed', origin)}
                              className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition"
                            >
                              <X size={13} /> Thất bại
                            </button>
                          </div>
                        </div>

                        {task.task_category === 'support' && task.clients && (
                          <SupportClientCredentials
                            client={task.clients}
                            supportedUserName={task.supported_user_name}
                            defaultExpanded={false}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const singleResolveRequiresProof =
    Boolean(activeTask) &&
    resolveStatus === 'completed' &&
    activeTask.action_type === 'bhxh' &&
    (resolveOrigin === 'dossier_drawer' || isDossierTask(activeTask));

  return (
    <div className="p-3 sm:p-4 max-w-7xl mx-auto space-y-3 pb-24">
      {proofTask && <TaskProofViewer task={proofTask} onClose={() => setProofTask(null)} />}

      {/* 1. THANH TIÊU ĐỀ & LỆNH NHANH (COMPACT HEADER) */}
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Bảng điều khiển</h1>
          <span className="text-xs text-slate-500 hidden sm:inline tabular-nums">
            {formatVnNumber(allOpenTasks.length)} việc đang mở · {formatVnNumber(completedTasks.length)} đã xong
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/recurring-tasks"
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium transition"
          >
            <CalendarClock size={15} className="text-blue-600" />
            <span>Định kỳ</span>
          </Link>
          <Link
            to="/new-task"
            className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition shadow-2xs text-xs sm:text-sm font-semibold"
          >
            <PlusCircle size={16} />
            <span>Tiếp nhận việc mới</span>
          </Link>
        </div>
      </div>

      {/* 2. DẢI CẢNH BÁO MỎNG 1 DÒNG (CHỈ HIỆN KHI CÓ NGHĨA VỤ CẦN CHÚ Ý) */}
      <PaymentFollowupReminder />

      {recurringError && (
        <p role="alert" className="bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg text-xs text-amber-900">
          {recurringError}
        </p>
      )}

      {bulkNotice && (
        <div
          role={bulkNotice.tone === 'error' ? 'alert' : 'status'}
          className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2 ${
            bulkNotice.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : bulkNotice.tone === 'warn'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{bulkNotice.text}</span>
          <div className="flex items-center gap-3 shrink-0">
            {bulkNotice.tone !== 'error' && workspaceTab !== 'history' && (
              <button
                type="button"
                onClick={() => setWorkspaceTab('history')}
                className="font-semibold underline hover:opacity-80"
              >
                Mở Lịch sử để bổ sung →
              </button>
            )}
            <button
              type="button"
              onClick={() => setBulkNotice(null)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Đóng thông báo"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* 3. KHUNG LÀM VIỆC CHÍNH DẠNG TAB MẬT ĐỘ CAO */}
      <div className="bg-white/95 rounded-xl shadow-xs border border-slate-200/85 overflow-hidden">
        {/* Hàng Tabs kiêm KPI gọn trên 1 dải */}
        <div className="px-3 pt-2.5 pb-2 border-b border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Phân khu công việc">
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'pending'}
              onClick={() => setWorkspaceTab('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition tabular-nums ${
                workspaceTab === 'pending'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Clock size={14} />
              <span>Đang thực hiện</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                  workspaceTab === 'pending' ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700'
                }`}
              >
                {formatVnNumber(pendingTasks.length)}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'dossiers'}
              onClick={() => setWorkspaceTab('dossiers')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition tabular-nums ${
                workspaceTab === 'dossiers'
                  ? 'bg-amber-500 text-white shadow-2xs'
                  : pendingDossiers.length > 0
                    ? 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <FileCheck size={14} />
              <span>Hồ sơ cần kiểm tra</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                  workspaceTab === 'dossiers'
                    ? 'bg-white/25 text-white'
                    : pendingDossiers.length > 0
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {formatVnNumber(pendingDossiers.length)}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'history'}
              onClick={() => setWorkspaceTab('history')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition tabular-nums ${
                workspaceTab === 'history'
                  ? 'bg-slate-800 text-white shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <History size={14} />
              <span>Lịch sử</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                  workspaceTab === 'history' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {formatVnNumber(completedTasks.length)}
              </span>
              {failedTasks.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                    workspaceTab === 'history' ? 'bg-rose-400/30 text-rose-100' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {formatVnNumber(failedTasks.length)} lỗi
                </span>
              )}
            </button>
          </div>

          {/* Nút Mở hết / Thu gọn */}
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => toggleAllGroups(workspaceTab, true)}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md font-medium transition"
            >
              Mở hết
            </button>
            <button
              type="button"
              onClick={() => toggleAllGroups(workspaceTab, false)}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-md font-medium transition"
            >
              Thu gọn
            </button>
          </div>
        </div>

        {/* Thanh Bộ lọc & Chọn đồng loạt */}
        {workspaceTab !== 'history' ? (
          <div className="px-3.5 py-2 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={eligibleInCurrentTab.length === 0}
                onClick={toggleSelectAllInTab}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-semibold transition tabular-nums ${
                  eligibleInCurrentTab.length === 0
                    ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                    : allEligibleSelectedInTab
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center ${
                    allEligibleSelectedInTab
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : someSelectedInTab
                        ? 'bg-emerald-100 border-emerald-500 text-emerald-700'
                        : 'border-slate-300 bg-white'
                  }`}
                >
                  {allEligibleSelectedInTab ? (
                    <Check size={11} strokeWidth={3} />
                  ) : someSelectedInTab ? (
                    <Minus size={11} strokeWidth={3} />
                  ) : null}
                </span>
                <span>Chọn tất cả ({formatVnNumber(eligibleInCurrentTab.length)})</span>
              </button>

              {selectedTasksList.length > 0 && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void executeBulkComplete(selectedTasksList, bulkNote)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-2xs transition disabled:opacity-50 tabular-nums"
                >
                  <CheckCheck size={14} />
                  <span>
                    {bulkBusy
                      ? 'Đang hoàn thành...'
                      : `Hoàn thành đồng loạt (${formatVnNumber(selectedTasksList.length)})`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setOnlyUrgent((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold transition tabular-nums ${
                  onlyUrgent
                    ? 'bg-red-600 text-white border-red-600'
                    : urgentTasks.length > 0
                      ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Bell size={12} />
                <span>Việc gấp ({formatVnNumber(urgentTasks.length)})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 flex-1 sm:w-56">
                <Search size={13} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={activeSearch}
                  onChange={(e) => setActiveSearch(e.target.value)}
                  placeholder="Tìm công ty, MST, nội dung..."
                  className="outline-none bg-transparent w-full text-slate-700"
                />
                {activeSearch && (
                  <button
                    type="button"
                    onClick={() => setActiveSearch('')}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    ×
                  </button>
                )}
              </div>

              <select
                aria-label="Lọc theo nghiệp vụ"
                value={activeDomain}
                onChange={(e) => setActiveDomain(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 outline-none"
              >
                {DOMAIN_FILTER_OPTIONS.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="px-3.5 py-2 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              {([
                ['all', `Tất cả (${formatVnNumber(historyTasks.length)})`],
                ['completed', `Hoàn thành (${formatVnNumber(completedTasks.length)})`],
                ['failed', `Thất bại (${formatVnNumber(failedTasks.length)})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setHistoryStatusFilter(key)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold transition tabular-nums ${
                    historyStatusFilter === key
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                <Building2 size={13} className="text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm khách hàng / nội dung..."
                  value={filterClient}
                  onChange={(e) => setFilterClient(e.target.value)}
                  className="outline-none bg-transparent w-40 text-slate-700"
                />
                {filterClient && (
                  <button onClick={() => setFilterClient('')} className="text-slate-400 hover:text-slate-600">
                    ×
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                <Calendar size={13} className="text-slate-400" />
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="outline-none bg-transparent text-slate-700"
                />
                {filterDate && (
                  <button onClick={() => setFilterDate('')} className="text-slate-400 hover:text-slate-600">
                    ×
                  </button>
                )}
              </div>

              {(filterClient || filterDate || historyStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterClient('');
                    setFilterDate('');
                    setHistoryStatusFilter('all');
                  }}
                  className="text-blue-600 hover:underline font-medium"
                >
                  Xóa lọc
                </button>
              )}
            </div>
          </div>
        )}

        {/* Nội dung Tab hiện tại */}
        {workspaceTab === 'pending' && renderOpenTaskGroups('pending')}
        {workspaceTab === 'dossiers' && renderOpenTaskGroups('dossiers')}

        {workspaceTab === 'history' && (
          <div>
            {groupedHistoryTasks.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-sm bg-white">
                {historyTasks.length === 0
                  ? 'Chưa có công việc nào đã xử lý.'
                  : 'Không tìm thấy công việc phù hợp với bộ lọc.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {groupedHistoryTasks.map((group) => {
                  const isExpanded = Boolean(expandedHistoryClients[group.clientId]);
                  const completedCount = group.tasks.filter((t) => t.status === 'completed').length;
                  const failedCount = group.tasks.filter((t) => t.status === 'failed').length;

                  return (
                    <div key={group.clientId} className="transition-colors">
                      <div
                        onClick={() => toggleGroupExpand('history', group.clientId)}
                        className={`px-3.5 py-2.5 flex items-center justify-between cursor-pointer select-none transition ${
                          isExpanded ? 'bg-slate-100/80 border-b border-slate-200' : 'hover:bg-slate-50 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`p-1 rounded-md transition ${
                              isExpanded ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </div>
                          <div className="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-slate-900 text-sm">{group.clientName}</h3>
                            {group.taxCode && (
                              <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                                {group.taxCode}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 ml-2 tabular-nums">
                          {completedCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                              <Check size={11} /> {formatVnNumber(completedCount)}
                            </span>
                          )}
                          {failedCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
                              <X size={11} /> {formatVnNumber(failedCount)}
                            </span>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="bg-slate-50/50">
                          <div className="p-3.5 grid grid-cols-1 lg:grid-cols-2 gap-3.5 xl:hidden">
                            {group.tasks.map((task) => (
                              <TaskHistoryCard
                                key={task.id}
                                task={task}
                                onEdit={() => setEditingTask(task)}
                                onOpenProof={() => openProof(task)}
                              />
                            ))}
                          </div>

                          <div className="hidden xl:block overflow-x-auto bg-white border-t border-slate-100">
                            <table className="w-full min-w-[1060px] table-fixed text-left text-xs">
                              <colgroup>
                                <col className="w-[96px]" />
                                <col className="w-[310px]" />
                                <col className="w-[125px]" />
                                <col className="w-[105px]" />
                                <col className="w-[125px]" />
                                <col className="w-[105px]" />
                                <col className="w-[220px]" />
                                <col className="w-[135px]" />
                              </colgroup>
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] uppercase font-semibold">
                                  <th className="py-2 px-3">Ngày xử lý</th>
                                  <th className="py-2 px-3">Nội dung</th>
                                  <th className="py-2 px-3">Tính chất</th>
                                  <th className="py-2 px-3">Kết quả</th>
                                  <th className="py-2 px-3">Mã hồ sơ</th>
                                  <th className="py-2 px-3">Bằng chứng</th>
                                  <th className="py-2 px-3">Ghi chú kết quả</th>
                                  <th className="py-2 px-3">Bổ sung / Log</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {group.tasks.map((t) => {
                                  const rowHasProof = Boolean(t.proof_image || t.proof_file?.includes('/'));
                                  return (
                                    <tr key={t.id} className="bg-white hover:bg-slate-50/80 transition align-top">
                                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap tabular-nums">
                                        {t.completed_at
                                          ? new Date(t.completed_at).toLocaleDateString('vi-VN')
                                          : new Date(t.created_at).toLocaleDateString('vi-VN')}
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-800 leading-relaxed break-words font-medium">
                                        {t.content}
                                      </td>
                                      <td className="py-2.5 px-3 whitespace-nowrap">
                                        {t.task_category === 'support' ? (
                                          <span className="px-2 py-0.5 bg-purple-50 text-purple-700 rounded-md font-medium">
                                            Hỗ trợ {t.supported_user_name}
                                          </span>
                                        ) : (
                                          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md">
                                            Nhiệm vụ chính
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 whitespace-nowrap">
                                        {t.status === 'completed' ? (
                                          <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md font-semibold">
                                            <Check size={11} /> Hoàn thành
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md font-semibold">
                                            <X size={11} /> Thất bại
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 font-mono font-semibold text-blue-700 break-words">
                                        {t.dossier_code || '—'}
                                      </td>
                                      <td className="py-2.5 px-3 whitespace-nowrap">
                                        {rowHasProof ? (
                                          <button
                                            type="button"
                                            onClick={() => openProof(t)}
                                            className="inline-flex items-center gap-1 text-blue-700 hover:bg-blue-100 bg-blue-50 px-2 py-1 rounded border border-blue-200 font-medium"
                                          >
                                            <Eye size={11} /> Xem ảnh
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setEditingTask(t)}
                                            className="text-slate-400 hover:text-emerald-700 underline"
                                          >
                                            + Đính kèm
                                          </button>
                                        )}
                                      </td>
                                      <td
                                        className="py-2.5 px-3 text-slate-600 leading-relaxed break-words"
                                        title={workNoteSummary(t.resolution_note)}
                                      >
                                        {t.resolution_note ? <WorkNoteView value={t.resolution_note} /> : '—'}
                                      </td>
                                      <td className="py-2.5 px-3 whitespace-nowrap">
                                        <button
                                          type="button"
                                          onClick={() => setEditingTask(t)}
                                          className="inline-flex items-center gap-1 text-blue-700 hover:bg-blue-100 bg-blue-50 px-2 py-1 rounded border border-blue-200 font-medium"
                                        >
                                          <Pencil size={11} /> {!rowHasProof ? 'Bổ sung / sửa' : 'Sửa / log'}
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {hasMoreHistory && (
              <div className="p-3.5 border-t border-slate-100 bg-slate-50/70 text-center">
                <button
                  type="button"
                  disabled={loadingMoreHistory}
                  onClick={loadMoreHistory}
                  className="px-4 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition disabled:opacity-50"
                >
                  {loadingMoreHistory ? 'Đang tải thêm lịch sử...' : 'Tải thêm 60 công việc cũ hơn'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* THANH NỔI HOÀN THÀNH ĐỒNG LOẠT (STICKY BULK ACTION BAR) */}
      {selectedTasksList.length > 0 && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-3xl bg-slate-900/95 text-white backdrop-blur-xs rounded-2xl shadow-2xl border border-slate-700 px-4 py-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-2.5">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold tabular-nums shrink-0">
              {formatVnNumber(selectedTasksList.length)} việc · {formatVnNumber(selectedCompanyCount)} cty
            </span>
            <input
              type="text"
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
              placeholder="Ghi chú chung (không bắt buộc — bổ sung sau được)..."
              className="bg-slate-800/90 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 outline-none focus:border-emerald-400 w-full sm:w-64"
            />
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => {
                setSelectedTaskIds(new Set());
                setBulkNote('');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
            >
              Bỏ chọn
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void executeBulkComplete(selectedTasksList, bulkNote)}
              className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50 tabular-nums"
            >
              <CheckCheck size={15} />
              <span>
                {bulkBusy
                  ? 'Đang lưu...'
                  : `Hoàn thành đồng loạt (${formatVnNumber(selectedTasksList.length)})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {editingTask && (
        <TaskEditModal
          task={editingTask}
          profile={profile}
          onClose={() => setEditingTask(null)}
          onSaved={() => void fetchTasks(true)}
        />
      )}

      {/* POPUP MODAL HOÀN THÀNH / THẤT BẠI ĐƠN LẺ */}
      {activeTask && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-base sm:text-lg text-gray-800 flex items-center gap-2">
                {resolveStatus === 'completed' ? (
                  resolveOrigin === 'normal_task' && isFilingTask(activeTask) && !isDossierTask(activeTask) ? (
                    <>
                      <CheckCircle2 size={20} className="text-blue-600" /> Ghi nhận nộp hồ sơ / Hoàn thành
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={20} className="text-emerald-600" /> Xác nhận Hoàn thành
                    </>
                  )
                ) : (
                  <>
                    <XCircle size={20} className="text-rose-600" /> Xác nhận Thất bại
                  </>
                )}
              </h3>
              <button
                onClick={() => setActiveTask(null)}
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ×
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1 text-slate-600 border border-slate-200">
              <p>
                Khách hàng: <strong className="text-slate-800">{activeTask.clients?.name}</strong>
              </p>
              <p>
                Nội dung: <strong className="text-slate-800">{activeTask.content}</strong>
              </p>
            </div>

            <form onSubmit={handleResolveTask} className="space-y-4">
              {resolveStatus === 'completed' && (isFilingTask(activeTask) || isDossierTask(activeTask)) && (
                <div className="bg-blue-50/70 p-3 rounded-lg border border-blue-200 space-y-1.5">
                  <label className="block text-xs font-semibold text-blue-900">
                    Mã hồ sơ điện tử{' '}
                    {resolveOrigin === 'dossier_drawer'
                      ? '*'
                      : '(Điền nếu vừa nộp hồ sơ để chuyển sang theo dõi kết quả)'}
                  </label>
                  <input
                    required={resolveOrigin === 'dossier_drawer'}
                    type="text"
                    value={dossierCode}
                    onChange={(e) => setDossierCode(e.target.value)}
                    placeholder="VD: 12345/2026/08009 (Để trống nếu việc đã xong hẳn)"
                    className="w-full px-3 py-2 border border-blue-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono bg-white"
                  />
                </div>
              )}

              {/* Đính kèm ảnh chứng minh: Bắt buộc với Hồ sơ BHXH, tùy chọn (có thể bổ sung sau) với các việc còn lại */}
              {resolveStatus === 'completed' && (
                <div
                  className={`p-3 rounded-lg border space-y-2 ${
                    singleResolveRequiresProof
                      ? 'bg-amber-50/70 border-amber-300'
                      : 'bg-slate-50/80 border-slate-200'
                  }`}
                >
                  <label className="block text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Camera
                      size={15}
                      className={singleResolveRequiresProof ? 'text-amber-700' : 'text-slate-500'}
                    />
                    {singleResolveRequiresProof
                      ? 'Hình chụp bằng chứng kết quả Hồ sơ BHXH (Bắt buộc) *'
                      : 'Hình ảnh bằng chứng (Không bắt buộc — có thể bổ sung sau)'}
                  </label>

                  <div
                    onPaste={(e) => {
                      const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
                      if (item) {
                        const file = item.getAsFile();
                        if (file) {
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setProofImage(reader.result as string);
                            const fileName = generateProofFileName(activeTask, dossierCode);
                            setProofFileName(fileName);
                            setProofFile(new File([file], fileName, { type: file.type }));
                          };
                          reader.readAsDataURL(file);
                        }
                      }
                    }}
                    tabIndex={0}
                    className="border border-dashed border-slate-300 rounded-lg p-3 bg-white flex flex-col sm:flex-row items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <span className="text-xs text-slate-600">
                      Nhấn vào đây rồi bấm{' '}
                      <kbd className="px-1.5 py-0.5 bg-slate-100 border rounded font-mono text-[11px]">Ctrl + V</kbd>{' '}
                      để dán ảnh chụp màn hình
                    </span>
                    <label className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition">
                      <Upload size={13} />
                      Chọn file ảnh
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, activeTask)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {proofImage && (
                    <div className="border rounded-md p-2 bg-white flex items-center gap-3">
                      <img
                        src={proofImage}
                        alt="Hình ảnh chứng minh"
                        className="object-contain h-20 w-28 rounded border bg-slate-50"
                      />
                      <div className="text-xs min-w-0 flex-1">
                        <p className="font-mono font-semibold text-slate-700 truncate">{proofFileName || 'Ảnh đã chọn'}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setProofImage('');
                            setProofFile(null);
                            setProofFileName('');
                          }}
                          className="text-rose-600 hover:underline mt-1"
                        >
                          Xóa ảnh
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <WorkNoteEditor
                label={
                  resolveStatus === 'completed'
                    ? 'Ghi chú kết quả (không bắt buộc — có thể bổ sung sau)'
                    : 'Lý do thất bại / cần bổ sung *'
                }
                value={resolutionNote}
                onChange={setResolutionNote}
                required={resolveStatus === 'failed'}
                onBusyChange={setResolutionNoteBusy}
              />

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTask(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={resolutionNoteBusy}
                  className={`disabled:opacity-50 px-4 py-2 text-white rounded-lg text-sm font-semibold shadow-2xs transition ${
                    resolveStatus === 'completed'
                      ? resolveOrigin === 'normal_task' && dossierCode.trim() && !isDossierTask(activeTask)
                        ? 'bg-blue-600 hover:bg-blue-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {resolveStatus === 'completed' &&
                  resolveOrigin === 'normal_task' &&
                  dossierCode.trim() &&
                  !isDossierTask(activeTask)
                    ? 'Ghi nhận nộp & Theo dõi'
                    : 'Xác nhận lưu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POPUP CẬP NHẬT TIẾN ĐỘ HỒ SƠ */}
      {dossierModalTask && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-gray-800 text-sm">Cập nhật tiến độ hồ sơ</h3>
              <button
                onClick={() => setDossierModalTask(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ×
              </button>
            </div>

            <div className="text-xs text-gray-600 bg-gray-50 p-2.5 rounded-lg border">
              <p>
                Khách hàng: <strong>{dossierModalTask.clients?.name}</strong>
              </p>
              <p>
                Mã hồ sơ:{' '}
                <span className="font-mono text-blue-700 font-bold">
                  {dossierModalTask.dossier_code || 'Chưa có'}
                </span>
              </p>
            </div>

            <form onSubmit={handleUpdateDossierProgress} className="space-y-3">
              <WorkNoteEditor
                label="Nội dung tiến độ mới *"
                value={progressInput}
                onChange={setProgressInput}
                required
                onBusyChange={setProgressNoteBusy}
              />

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDossierModalTask(null)}
                  className="px-3 py-1.5 bg-gray-100 text-gray-600 rounded-lg text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={progressNoteBusy}
                  className="disabled:opacity-50 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700"
                >
                  Lưu tiến độ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL HỎI TIẾP NHẬN LẠI KHI HỒ SƠ THẤT BẠI */}
      {failedRetryTask && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 border border-rose-200">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-rose-100 text-rose-600 rounded-full">
                <AlertCircle size={24} />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-base">Hồ sơ chưa đạt / Thất bại</h3>
                <p className="text-xs text-gray-500">Đã ghi nhận lý do vào lịch sử hồ sơ</p>
              </div>
            </div>

            <div className="bg-rose-50/70 p-3.5 rounded-xl border border-rose-200 text-xs space-y-1.5 text-gray-700">
              <p>
                Khách hàng: <strong className="text-gray-900">{failedRetryTask.clients?.name}</strong>
              </p>
              <p>
                Mã HS cũ:{' '}
                <span className="font-mono text-blue-700 font-bold">
                  {failedRetryTask.dossier_code || 'Không có'}
                </span>
              </p>
              <p className="text-rose-800 font-medium pt-1 border-t border-rose-200/60">
                Lý do thất bại / Cần bổ sung:
              </p>
              <div className="italic text-rose-900 bg-white p-2 rounded border border-rose-200">
                <WorkNoteView value={failedRetryTask.resolution_note} />
              </div>
            </div>

            <div className="text-sm text-gray-800 font-semibold">
              Bạn có muốn thực hiện lại hồ sơ này không?
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setFailedRetryTask(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition"
              >
                Không, đóng lại
              </button>
              <button
                type="button"
                onClick={() => {
                  const retryObj = {
                    client_id: failedRetryTask.client_id,
                    content: failedRetryTask.content,
                    contact_person: failedRetryTask.contact_person,
                    task_category: failedRetryTask.task_category || 'main',
                    supported_user_id: failedRetryTask.supported_user_id,
                    action_type: failedRetryTask.action_type,
                    info_provided: failedRetryTask.info_provided || '',
                    info_pending: failedRetryTask.info_pending || '',
                    is_urgent: failedRetryTask.is_urgent || false,
                    dossier_code: '',
                    notes: failedRetryTask.resolution_note
                      ? prependWorkNote(failedRetryTask.resolution_note, 'Lý do nộp/thực hiện lại:')
                      : 'Thực hiện nộp lại hồ sơ',
                  };
                  setFailedRetryTask(null);
                  navigate('/new-task', { state: { retryTask: retryObj } });
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-2xs transition flex items-center gap-1.5"
              >
                <Check size={16} /> Có, tiếp nhận lại ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
