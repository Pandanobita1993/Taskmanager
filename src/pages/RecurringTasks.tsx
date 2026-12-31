import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Copy,
  HelpCircle,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { matchesClientSearch } from '../lib/clientSearch';
import { supabase } from '../lib/supabase';
import { readCachedProfile } from '../lib/profile';
import {
  nextRecurringDate,
  QUARTER_MONTH_OPTIONS,
  RECURRING_DOMAINS,
  recurringDateLabel,
  recurringScheduleLabel,
  renderRecurringContent,
  vietnamToday,
  WEEK_DAYS,
} from '../lib/recurringTasks';
import type { QuarterMonthPosition, RecurringFrequency, RecurringSchedule } from '../lib/recurringTasks';
import { formatVnNumber } from '../lib/numberFormat';

interface TaskDraftItem extends RecurringSchedule {
  local_key: string;
  request_id: string;
  action_type: string;
  content: string;
  notes: string;
  quarter_month: QuarterMonthPosition;
}

interface BatchSetupState {
  mode: 'create_batch' | 'edit_single';
  edit_id: string;
  edit_client_name: string;
  client_ids: string[];
  items: TaskDraftItem[];
}

type GroupMode = 'by_task' | 'by_client';

const QUICK_RECURRING_PRESETS: Array<{
  label: string;
  action_type: string;
  content: string;
  frequency: RecurringFrequency;
  month_day: number;
  quarter_month: QuarterMonthPosition;
}> = [
  {
    label: 'Nhắc đóng phí BHXH tháng',
    action_type: 'bhxh',
    content: 'Nhắc khách đóng phí BHXH tháng {{thang}}/{{nam}}',
    frequency: 'monthly',
    month_day: 5,
    quarter_month: 1,
  },
  {
    label: 'Kê khai thuế GTGT hàng quý (Đầu quý)',
    action_type: 'ke_toan',
    content: 'Kê khai tờ khai thuế GTGT Quý {{quy_truoc}}/{{nam_quy_truoc}}',
    frequency: 'quarterly',
    month_day: 15,
    quarter_month: 1,
  },
  {
    label: 'Kê khai thuế TNCN & Tạm tính TNDN quý (Đầu quý)',
    action_type: 'ke_toan',
    content: 'Kê khai thuế TNCN & tạm tính thuế TNDN Quý {{quy_truoc}}/{{nam_quy_truoc}}',
    frequency: 'quarterly',
    month_day: 20,
    quarter_month: 1,
  },
  {
    label: 'Thu thập chứng từ & đối chiếu giữa quý',
    action_type: 'ke_toan',
    content: 'Thu thập hóa đơn, sổ phụ ngân hàng giữa Quý {{quy}}/{{nam}}',
    frequency: 'quarterly',
    month_day: 15,
    quarter_month: 2,
  },
  {
    label: 'Rà soát chứng từ & chốt sổ cuối quý',
    action_type: 'ra_soat',
    content: 'Rà soát hóa đơn chứng từ & đối chiếu sổ sách cuối Quý {{quy}}/{{nam}}',
    frequency: 'quarterly',
    month_day: 25,
    quarter_month: 3,
  },
];

function createEmptyItem(today: string, overrides?: Partial<TaskDraftItem>): TaskDraftItem {
  return {
    local_key: crypto.randomUUID(),
    request_id: crypto.randomUUID(),
    action_type: 'ke_toan',
    content: '',
    notes: '',
    frequency: 'monthly',
    month_day: 5,
    week_day: 1,
    quarter_month: 1,
    start_on: today,
    end_on: '',
    ...overrides,
  };
}

export default function RecurringTasks() {
  const [profile] = useState(readCachedProfile);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showHelp, setShowHelp] = useState(false);

  // Bộ lọc danh sách lịch đã thiết lập
  const [listSearch, setListSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'paused'>('all');
  const [freqFilter, setFreqFilter] = useState<'all' | RecurringFrequency>('all');
  const [groupMode, setGroupMode] = useState<GroupMode>('by_task');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Modal thiết lập (Hỗ trợ nhiều công việc × nhiều công ty hoặc sửa 1 lịch)
  const [setup, setSetup] = useState<BatchSetupState | null>(null);
  const [formError, setFormError] = useState('');
  const [clientSearch, setClientSearch] = useState('');

  const today = data?.today || vietnamToday();

  const load = useCallback(async () => {
    if (!profile.id) {
      setError('Hãy thiết lập hồ sơ nhân viên trước.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const synced = await supabase.rpc('sync_my_recurring_tasks', { p_staff_id: profile.id });
      if (synced.error) throw synced.error;
      const result = await supabase.rpc('recurring_tasks_portal', { p_staff_id: profile.id });
      if (result.error) throw result.error;
      setData(result.data);
      if (synced.data?.failed_count) {
        setError('Có lịch chưa tạo được việc. Xem thông báo tại từng lịch bên dưới.');
      }
    } catch (err: any) {
      setError(
        err.code === 'PGRST202'
          ? 'Tính năng đang chờ cài phần lịch tự động ở Supabase. Vui lòng liên hệ người quản trị.'
          : err.message || 'Không tải được lịch. Vui lòng thử lại.',
      );
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNewBatchModal() {
    setClientSearch('');
    setFormError('');
    setMessage('');
    setSetup({
      mode: 'create_batch',
      edit_id: '',
      edit_client_name: '',
      client_ids: [],
      items: [
        createEmptyItem(today, {
          action_type: profile.department === 'BHXH' ? 'bhxh' : 'ke_toan',
          content:
            profile.department === 'BHXH'
              ? 'Nhắc khách đóng phí BHXH tháng {{thang}}/{{nam}}'
              : 'Kê khai tờ khai thuế GTGT Quý {{quy_truoc}}/{{nam_quy_truoc}}',
          frequency: profile.department === 'BHXH' ? 'monthly' : 'quarterly',
          month_day: profile.department === 'BHXH' ? 5 : 15,
          quarter_month: 1,
        }),
      ],
    });
  }

  function openEditSingleModal(row: any) {
    setClientSearch('');
    setFormError('');
    setMessage('');
    setSetup({
      mode: 'edit_single',
      edit_id: row.id,
      edit_client_name: row.client_name,
      client_ids: [row.client_id],
      items: [
        {
          local_key: row.id,
          request_id: row.request_id,
          action_type: row.action_type,
          content: row.content,
          notes: row.notes || '',
          frequency: row.frequency,
          month_day: row.month_day || 5,
          week_day: row.week_day || 1,
          quarter_month: (Number(row.quarter_month) >= 1 && Number(row.quarter_month) <= 3
            ? Number(row.quarter_month)
            : 1) as QuarterMonthPosition,
          start_on: row.start_on,
          end_on: row.end_on || '',
        },
      ],
    });
  }

  function updateItem(localKey: string, patch: Partial<TaskDraftItem>) {
    setSetup((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.local_key === localKey
            ? {
                ...item,
                ...patch,
                request_id: prev.mode === 'edit_single' ? item.request_id : crypto.randomUUID(),
              }
            : item,
        ),
      };
    });
  }

  function addBlankItem() {
    setSetup((prev) => {
      if (!prev) return null;
      const last = prev.items[prev.items.length - 1];
      return {
        ...prev,
        items: [
          ...prev.items,
          createEmptyItem(today, {
            action_type: last?.action_type || 'ke_toan',
            frequency: last?.frequency || 'monthly',
            month_day: last?.month_day || 5,
            week_day: last?.week_day || 1,
            quarter_month: last?.quarter_month || 1,
            start_on: last?.start_on || today,
            end_on: last?.end_on || '',
          }),
        ],
      };
    });
  }

  function addPresetItem(preset: (typeof QUICK_RECURRING_PRESETS)[number]) {
    setSetup((prev) => {
      if (!prev) return null;
      // Nếu dòng đầu tiên đang trống nội dung thì điền thẳng vào dòng đầu
      if (prev.items.length === 1 && !prev.items[0].content.trim()) {
        return {
          ...prev,
          items: [
            {
              ...prev.items[0],
              action_type: preset.action_type,
              content: preset.content,
              frequency: preset.frequency,
              month_day: preset.month_day,
              quarter_month: preset.quarter_month,
              request_id: crypto.randomUUID(),
            },
          ],
        };
      }
      return {
        ...prev,
        items: [
          ...prev.items,
          createEmptyItem(today, {
            action_type: preset.action_type,
            content: preset.content,
            frequency: preset.frequency,
            month_day: preset.month_day,
            quarter_month: preset.quarter_month,
          }),
        ],
      };
    });
  }

  function duplicateItem(item: TaskDraftItem) {
    setSetup((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            ...item,
            local_key: crypto.randomUUID(),
            request_id: crypto.randomUUID(),
          },
        ],
      };
    });
  }

  function removeItem(localKey: string) {
    setSetup((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((i) => i.local_key !== localKey),
      };
    });
  }

  function syncScheduleFromFirstItem() {
    setSetup((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      const first = prev.items[0];
      return {
        ...prev,
        items: prev.items.map((item, idx) =>
          idx === 0
            ? item
            : {
                ...item,
                frequency: first.frequency,
                month_day: first.month_day,
                week_day: first.week_day,
                quarter_month: first.quarter_month,
                start_on: first.start_on,
                end_on: first.end_on,
                request_id: crypto.randomUUID(),
              },
        ),
      };
    });
  }

  async function submitSetup(event: React.FormEvent) {
    event.preventDefault();
    if (!setup || saving) return;
    setFormError('');

    if (!setup.client_ids.length) {
      return setFormError('Chọn ít nhất một công ty / khách hàng áp dụng.');
    }

    for (let i = 0; i < setup.items.length; i++) {
      const item = setup.items[i];
      const prefix = setup.items.length > 1 ? `Công việc #${i + 1}: ` : '';
      if (!item.content.trim()) {
        return setFormError(`${prefix}Vui lòng nhập nội dung công việc.`);
      }
      if ((item.frequency === 'monthly' || item.frequency === 'quarterly') && (item.month_day < 1 || item.month_day > 31)) {
        return setFormError(`${prefix}Ngày trong tháng phải từ 1 đến 31.`);
      }
      if (setup.mode === 'create_batch' && !nextRecurringDate(item, today)) {
        return setFormError(`${prefix}Chưa có ngày tạo việc hợp lệ trong khoảng bắt đầu / kết thúc đã chọn.`);
      }
    }

    setSaving(true);
    try {
      if (setup.mode === 'edit_single') {
        const single = setup.items[0];
        const { error: saveError } = await supabase.rpc('save_recurring_tasks', {
          p_staff_id: profile.id,
          p_client_ids: setup.client_ids,
          p_template: {
            id: setup.edit_id,
            request_id: single.request_id,
            action_type: single.action_type,
            content: single.content,
            notes: single.notes,
            frequency: single.frequency,
            month_day: single.frequency === 'monthly' || single.frequency === 'quarterly' ? single.month_day : null,
            week_day: single.frequency === 'weekly' ? single.week_day : null,
            quarter_month: single.frequency === 'quarterly' ? single.quarter_month : null,
            start_on: single.start_on,
            end_on: single.end_on,
          },
        });
        if (saveError) throw saveError;
        setSetup(null);
        setMessage('Đã lưu cập nhật lịch định kỳ.');
        await load();
        return;
      }

      // Thiết lập đồng loạt M đầu việc x N công ty
      const payloadTemplates = setup.items.map((item) => ({
        request_id: item.request_id,
        action_type: item.action_type,
        content: item.content,
        notes: item.notes,
        frequency: item.frequency,
        month_day: item.frequency === 'monthly' || item.frequency === 'quarterly' ? item.month_day : null,
        week_day: item.frequency === 'weekly' ? item.week_day : null,
        quarter_month: item.frequency === 'quarterly' ? item.quarter_month : null,
        start_on: item.start_on,
        end_on: item.end_on,
      }));

      const batchRes = await supabase.rpc('save_recurring_tasks_batch', {
        p_staff_id: profile.id,
        p_templates: payloadTemplates,
        p_client_ids: setup.client_ids,
      });

      if (!batchRes.error && batchRes.data) {
        const totalRules = batchRes.data.ids?.length || setup.items.length * setup.client_ids.length;
        const createdJobs = batchRes.data.generation?.created_count || 0;
        setSetup(null);
        setMessage(
          `Đã thiết lập ${formatVnNumber(setup.items.length)} đầu việc cho ${formatVnNumber(setup.client_ids.length)} công ty (tổng ${formatVnNumber(totalRules)} lịch).` +
            (createdJobs ? ` Đã tạo ngay ${formatVnNumber(createdJobs)} công việc đến hạn hôm nay.` : ''),
        );
        await load();
        return;
      }

      // Fallback nếu Supabase chưa chạy file supabase-ui-bulk-quarterly-migration.sql
      if (batchRes.error && batchRes.error.code === 'PGRST202') {
        const hasQuarterly = setup.items.some((i) => i.frequency === 'quarterly');
        if (hasQuarterly) {
          throw new Error(
            'Chu kỳ Hằng quý cần chạy file cập nhật SQL "supabase-ui-bulk-quarterly-migration.sql" trên Supabase để kích hoạt.',
          );
        }
        let totalSaved = 0;
        let totalGenerated = 0;
        for (const tpl of payloadTemplates) {
          const singleRes = await supabase.rpc('save_recurring_tasks', {
            p_staff_id: profile.id,
            p_client_ids: setup.client_ids,
            p_template: tpl,
          });
          if (singleRes.error) throw singleRes.error;
          totalSaved += singleRes.data?.ids?.length || 0;
          totalGenerated += singleRes.data?.generation?.created_count || 0;
        }
        setSetup(null);
        setMessage(
          `Đã thiết lập ${formatVnNumber(setup.items.length)} đầu việc cho ${formatVnNumber(setup.client_ids.length)} công ty (tổng ${formatVnNumber(totalSaved)} lịch).` +
            (totalGenerated ? ` Đã tạo ngay ${formatVnNumber(totalGenerated)} công việc đến hạn.` : ''),
        );
        await load();
        return;
      }

      throw batchRes.error;
    } catch (err: any) {
      setFormError(err?.message || 'Chưa lưu được lịch. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleSingle(row: any) {
    if (saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await supabase.rpc('set_recurring_task_active', {
        p_staff_id: profile.id,
        p_template_id: row.id,
        p_active: !row.is_active,
      });
      if (result.error) throw result.error;
      setMessage(
        row.is_active
          ? 'Đã tạm dừng lịch. Các công việc đã tạo vẫn được giữ lại.'
          : 'Đã tiếp tục lịch từ hôm nay; không tạo bù các kỳ đã tạm dừng.',
      );
      await load();
    } catch (err: any) {
      setError(err.message || 'Chưa cập nhật được lịch.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleGroupRows(rows: any[], targetActive: boolean) {
    if (saving) return;
    const changeable = rows.filter((r) => {
      const ended = r.end_on && r.next_run_on > r.end_on;
      if (targetActive && (ended || r.client_archived)) return false;
      return Boolean(r.is_active) !== targetActive;
    });
    if (changeable.length === 0) return;

    setSaving(true);
    setError('');
    setMessage('');
    try {
      for (const r of changeable) {
        const res = await supabase.rpc('set_recurring_task_active', {
          p_staff_id: profile.id,
          p_template_id: r.id,
          p_active: targetActive,
        });
        if (res.error) throw res.error;
      }
      setMessage(
        targetActive
          ? `Đã bật lại ${formatVnNumber(changeable.length)} lịch định kỳ.`
          : `Đã tạm dừng ${formatVnNumber(changeable.length)} lịch định kỳ.`,
      );
      await load();
    } catch (err: any) {
      setError(err.message || 'Chưa cập nhật được nhóm lịch.');
    } finally {
      setSaving(false);
    }
  }

  const clients = data?.clients || [];
  const visibleClients = useMemo(
    () => clients.filter((c: any) => matchesClientSearch(`${c.name} ${c.tax_code}`, clientSearch)),
    [clients, clientSearch],
  );

  const templates = useMemo(
    () =>
      [...(data?.templates || [])].sort(
        (a: any, b: any) =>
          b.created_at.localeCompare(a.created_at) ||
          a.client_name.localeCompare(b.client_name, 'vi') ||
          a.id.localeCompare(b.id),
      ),
    [data?.templates],
  );

  const filteredTemplates = useMemo(
    () =>
      templates.filter((row: any) => {
        if (filter !== 'all' && (filter === 'active' ? !row.is_active : row.is_active)) return false;
        if (freqFilter !== 'all' && row.frequency !== freqFilter) return false;
        if (listSearch.trim()) {
          if (!matchesClientSearch(`${row.client_name} ${row.content} ${row.notes || ''}`, listSearch)) return false;
        }
        return true;
      }),
    [templates, filter, freqFilter, listSearch],
  );

  // Gom nhóm để hiển thị siêu gọn gàng thay vì hàng trăm thẻ rời rạc
  const groupedSections = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        title: string;
        subtitle: string;
        badgeText: string;
        rows: any[];
      }
    >();

    filteredTemplates.forEach((row: any) => {
      if (groupMode === 'by_task') {
        const domainName = RECURRING_DOMAINS.find(([k]) => k === row.action_type)?.[1] || row.action_type;
        const schedText = recurringScheduleLabel(row);
        const key = `${row.action_type}|${row.frequency}|${row.month_day || ''}|${row.week_day || ''}|${row.quarter_month || ''}|${row.content.trim()}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            title: row.content,
            subtitle: `${schedText} · ${domainName}`,
            badgeText: domainName,
            rows: [],
          });
        }
        map.get(key)!.rows.push(row);
      } else {
        const key = String(row.client_id);
        if (!map.has(key)) {
          map.set(key, {
            key,
            title: row.client_name,
            subtitle: 'Danh sách đầu việc định kỳ của công ty',
            badgeText: '',
            rows: [],
          });
        }
        map.get(key)!.rows.push(row);
      }
    });

    return Array.from(map.values());
  }, [filteredTemplates, groupMode]);

  const field = 'mt-1 w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500';

  const existingRowForEdit =
    setup?.mode === 'edit_single' ? templates.find((r: any) => r.id === setup.edit_id) : null;

  return (
    <div className="p-3 sm:p-5 max-w-6xl mx-auto space-y-3.5">
      {/* Header tinh gọn */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarClock size={20} className="text-blue-600" />
            Công việc định kỳ
          </h1>
          <span className="text-xs text-slate-500 tabular-nums">
            {profile.fullName} · {formatVnNumber(templates.length)} lịch
          </span>
          <button
            type="button"
            onClick={() => setShowHelp((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs text-blue-700 hover:bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200 font-medium transition"
          >
            <HelpCircle size={13} />
            {showHelp ? 'Ẩn hướng dẫn' : 'Hướng dẫn'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={loading || saving}
            onClick={() => void load()}
            className="bg-white hover:bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw size={14} /> Làm mới
          </button>
          <button
            disabled={!data || saving}
            onClick={openNewBatchModal}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
          >
            <Plus size={16} /> Thiết lập lịch định kỳ
          </button>
        </div>
      </div>

      {showHelp && (
        <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-950 space-y-1">
          <p>
            • <strong>Thiết lập 1 lượt đa việc × đa công ty:</strong> Chọn nhiều công ty cùng lúc và thêm nhiều đầu việc (Hằng ngày / Hằng tuần / Hằng tháng / Hằng quý) chỉ trong 1 lần lưu.
          </p>
          <p>
            • <strong>Định kỳ Hằng quý (3 tháng/lần):</strong> Hỗ trợ chọn rõ <em>Đầu quý (T1, 4, 7, 10)</em>, <em>Giữa quý (T2, 5, 8, 11)</em> hoặc <em>Cuối quý (T3, 6, 9, 12)</em>.
          </p>
          <p>
            • Dùng biến <code>{'{{thang}}'}</code>, <code>{'{{nam}}'}</code>, <code>{'{{ngay}}'}</code>, <code>{'{{quy}}'}</code> (quý hiện tại) hoặc <code>{'{{quy_truoc}}'}</code> / <code>{'{{nam_quy_truoc}}'}</code> (rất tiện cho tờ khai quý trước nộp vào đầu quý sau) để tự điền nội dung trên <Link to="/" className="underline font-semibold">Bảng điều khiển</Link>.
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm">
          {message}
        </p>
      )}
      {data && !data.scheduler_ready && (
        <p role="alert" className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3.5 py-2 text-xs">
          Lịch chạy nền chưa được bật ở Supabase. Hiện hệ thống tự động tạo việc đến hạn ngay khi bạn mở ứng dụng.
        </p>
      )}

      {/* Thanh công cụ lọc & chế độ gom nhóm */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGroupMode('by_task')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold border transition ${
              groupMode === 'by_task'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers size={13} /> Gom theo đầu việc
          </button>
          <button
            type="button"
            onClick={() => setGroupMode('by_client')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold border transition ${
              groupMode === 'by_client'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Building2 size={13} /> Gom theo công ty
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            <Search size={13} className="text-slate-400" />
            <input
              type="text"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Tìm công ty, nội dung..."
              className="bg-transparent outline-none w-40 text-slate-700"
            />
            {listSearch && (
              <button type="button" onClick={() => setListSearch('')} className="text-slate-400 hover:text-slate-700">
                ×
              </button>
            )}
          </div>

          <select
            aria-label="Lọc chu kỳ"
            value={freqFilter}
            onChange={(e) => setFreqFilter(e.target.value as any)}
            className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
          >
            <option value="all">Mọi chu kỳ</option>
            <option value="quarterly">Hằng quý (3 tháng)</option>
            <option value="monthly">Hằng tháng</option>
            <option value="weekly">Hằng tuần</option>
            <option value="daily">Hằng ngày</option>
          </select>

          <select
            aria-label="Lọc trạng thái lịch"
            value={filter}
            onChange={(e) => setFilter(e.target.value as any)}
            className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang bật</option>
            <option value="paused">Đã tạm dừng</option>
          </select>
        </div>
      </div>

      {/* Danh sách nhóm lịch định kỳ */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-sm">
          Đang kiểm tra lịch định kỳ...
        </div>
      ) : data && !groupedSections.length ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500 text-sm">
          Chưa có lịch định kỳ nào khớp bộ lọc. Nhấn <strong>Thiết lập lịch định kỳ</strong> để tạo mới.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 shadow-2xs">
          {groupedSections.map((section) => {
            const isExpanded = Boolean(expandedGroups[section.key]);
            const activeCount = section.rows.filter((r) => r.is_active && !(r.end_on && r.next_run_on > r.end_on) && !r.client_archived).length;
            const pausedCount = section.rows.length - activeCount;

            return (
              <div key={section.key}>
                <div
                  onClick={() => setExpandedGroups((prev) => ({ ...prev, [section.key]: !prev[section.key] }))}
                  className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer select-none transition ${
                    isExpanded ? 'bg-blue-50/55 border-b border-blue-100' : 'hover:bg-slate-50/90 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className={`p-1 rounded-md transition shrink-0 ${
                        isExpanded ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-slate-900 truncate">{section.title}</p>
                      <p className="text-xs text-blue-700 font-medium mt-0.5 truncate">{section.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums" onClick={(e) => e.stopPropagation()}>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {formatVnNumber(activeCount)} bật
                    </span>
                    {pausedCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                        {formatVnNumber(pausedCount)} dừng
                      </span>
                    )}
                    {section.rows.length > 1 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void toggleGroupRows(section.rows, activeCount < section.rows.length)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {activeCount < section.rows.length ? <Play size={12} /> : <Pause size={12} />}
                        <span className="hidden sm:inline">
                          {activeCount < section.rows.length ? 'Bật cả nhóm' : 'Dừng cả nhóm'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="divide-y divide-slate-100 bg-white">
                    {section.rows.map((row: any) => {
                      const ended = row.end_on && row.next_run_on > row.end_on;
                      const status = row.client_archived
                        ? 'Khách đã lưu trữ'
                        : ended
                          ? 'Đã kết thúc'
                          : row.is_active
                            ? 'Đang bật'
                            : 'Tạm dừng';
                      const domainLabel =
                        RECURRING_DOMAINS.find(([key]) => key === row.action_type)?.[1] || row.action_type;

                      return (
                        <div
                          key={row.id}
                          className="px-4 py-3 pl-9 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-slate-800">
                                {groupMode === 'by_task' ? row.client_name : row.content}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.2 text-[11px] font-semibold ${
                                  status === 'Đang bật'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {status}
                              </span>
                              {groupMode === 'by_client' && (
                                <span className="text-xs text-blue-700 font-medium">
                                  {recurringScheduleLabel(row)} · {domainLabel}
                                </span>
                              )}
                            </div>

                            {row.notes && (
                              <p className="text-xs text-slate-500 whitespace-pre-wrap">Ghi chú: {row.notes}</p>
                            )}

                            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                              <span>
                                Từ {recurringDateLabel(row.start_on)}
                                {row.end_on ? ` → ${recurringDateLabel(row.end_on)}` : ' · Không giới hạn'}
                              </span>
                              <span>Đã tạo: {formatVnNumber(row.generated_count)} việc</span>
                              <span>
                                Kỳ tới:{' '}
                                <strong className="text-slate-700">
                                  {row.is_active && !ended && !row.client_archived
                                    ? recurringDateLabel(row.next_run_on)
                                    : '—'}
                                </strong>
                              </span>
                            </div>

                            {row.last_error && (
                              <p role="alert" className="text-xs text-red-700 bg-red-50 px-2.5 py-1.5 rounded-lg">
                                {row.last_error}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              disabled={saving || row.client_archived}
                              onClick={() => openEditSingleModal(row)}
                              className="border border-slate-200 hover:bg-blue-50 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-700 inline-flex gap-1 items-center disabled:opacity-50"
                            >
                              <Pencil size={12} /> Sửa
                            </button>
                            <button
                              disabled={saving || (!row.is_active && (ended || row.client_archived))}
                              onClick={() => void toggleSingle(row)}
                              className="border border-slate-200 hover:bg-slate-100 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 inline-flex gap-1 items-center disabled:opacity-50"
                            >
                              {row.is_active ? <Pause size={12} /> : <Play size={12} />}
                              {row.is_active ? 'Tạm dừng' : 'Tiếp tục'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL THIẾT LẬP ĐA CÔNG VIỆC × ĐA CÔNG TY (+ HẰNG QUÝ ĐẦU/GIỮA/CUỐI QUÝ) */}
      {setup && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs grid place-items-center p-3 sm:p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="recurring-form-title"
            className={`bg-white rounded-2xl shadow-2xl w-full ${
              setup.mode === 'create_batch' ? 'max-w-5xl' : 'max-w-2xl'
            } max-h-[92vh] flex flex-col overflow-hidden`}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex justify-between items-center gap-2 bg-white">
              <div>
                <h2 id="recurring-form-title" className="font-bold text-base sm:text-lg text-slate-900">
                  {setup.mode === 'edit_single'
                    ? 'Chỉnh sửa lịch định kỳ'
                    : 'Thiết lập công việc định kỳ (1 lượt nhiều việc · nhiều công ty)'}
                </h2>
                {setup.mode === 'create_batch' && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chọn danh sách công ty bên trái và cấu hình 1 hoặc nhiều đầu việc định kỳ bên phải.
                  </p>
                )}
              </div>
              <button
                disabled={saving}
                type="button"
                aria-label="Đóng thiết lập lịch"
                onClick={() => setSetup(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={submitSetup} className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <fieldset
                disabled={saving}
                className={`flex-1 min-h-0 overflow-y-auto ${
                  setup.mode === 'create_batch'
                    ? 'grid grid-cols-1 lg:grid-cols-[310px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-200'
                    : 'p-5 space-y-4'
                }`}
              >
                {/* CỘT 1: CHỌN CÔNG TY ÁP DỤNG */}
                {setup.mode === 'edit_single' ? (
                  <div className="bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-800">
                    Công ty: {setup.edit_client_name}
                  </div>
                ) : (
                  <div className="p-4 flex flex-col gap-2.5 bg-slate-50/50">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                        1. Công ty áp dụng *
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-xs font-bold tabular-nums">
                        Đã chọn {formatVnNumber(setup.client_ids.length)}
                      </span>
                    </div>

                    <input
                      aria-label="Tìm khách để tạo lịch"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Tìm tên công ty hoặc MST..."
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:ring-2 focus:ring-blue-500"
                    />

                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setSetup((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  client_ids: [
                                    ...new Set([...prev.client_ids, ...visibleClients.map((c: any) => c.id)]),
                                  ],
                                }
                              : null,
                          )
                        }
                        className="text-blue-700 font-semibold hover:underline"
                      >
                        Chọn tất cả đang lọc ({formatVnNumber(visibleClients.length)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSetup((prev) => (prev ? { ...prev, client_ids: [] } : null))}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        Bỏ chọn
                      </button>
                    </div>

                    <div className="flex-1 min-h-48 max-h-[55vh] overflow-y-auto border border-slate-200 rounded-xl bg-white divide-y divide-slate-100">
                      {visibleClients.map((client: any) => {
                        const checked = setup.client_ids.includes(client.id);
                        return (
                          <label
                            key={client.id}
                            className={`flex items-start gap-2 px-3 py-2 text-xs cursor-pointer transition ${
                              checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSetup((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        client_ids: e.target.checked
                                          ? [...prev.client_ids, client.id]
                                          : prev.client_ids.filter((id) => id !== client.id),
                                      }
                                    : null,
                                )
                              }
                              className="mt-0.5 rounded text-blue-600"
                            />
                            <span className="min-w-0">
                              <span className="font-semibold text-slate-800 block leading-snug break-words">
                                {client.name}
                              </span>
                              <small className="text-slate-500 font-mono">MST {client.tax_code}</small>
                            </span>
                          </label>
                        );
                      })}
                      {!visibleClients.length && (
                        <p className="p-4 text-xs text-slate-500 text-center">
                          Không có công ty phù hợp trong phạm vi phụ trách.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* CỘT 2: DANH SÁCH ĐẦU VIỆC ĐỊNH KỲ */}
                <div className={setup.mode === 'create_batch' ? 'p-4 sm:p-5 space-y-4 overflow-y-auto' : 'space-y-4'}>
                  {setup.mode === 'create_batch' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                          2. Danh sách đầu việc định kỳ ({formatVnNumber(setup.items.length)} việc)
                        </span>
                        <div className="flex items-center gap-2">
                          {setup.items.length > 1 && (
                            <button
                              type="button"
                              onClick={syncScheduleFromFirstItem}
                              className="text-xs text-blue-700 hover:underline font-medium"
                            >
                              Đồng bộ chu kỳ theo việc #1
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={addBlankItem}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Plus size={13} /> Thêm đầu việc
                          </button>
                        </div>
                      </div>

                      {/* Mẫu chèn nhanh 1 chạm */}
                      <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                        <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1 mr-1">
                          <Sparkles size={12} className="text-amber-500" /> Mẫu nhanh:
                        </span>
                        {QUICK_RECURRING_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => addPresetItem(preset)}
                            className="px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-[11px] font-medium transition"
                          >
                            + {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3.5">
                    {setup.items.map((item, idx) => {
                      const sameScheduleAsExisting =
                        existingRowForEdit &&
                        existingRowForEdit.frequency === item.frequency &&
                        existingRowForEdit.start_on === item.start_on &&
                        (item.frequency !== 'monthly' || existingRowForEdit.month_day === item.month_day) &&
                        (item.frequency !== 'quarterly' ||
                          (existingRowForEdit.month_day === item.month_day &&
                            Number(existingRowForEdit.quarter_month ?? 1) === Number(item.quarter_month))) &&
                        (item.frequency !== 'weekly' || existingRowForEdit.week_day === item.week_day);

                      const previewNext = sameScheduleAsExisting
                        ? !item.end_on || existingRowForEdit.next_run_on <= item.end_on
                          ? existingRowForEdit.next_run_on
                          : null
                        : nextRecurringDate(item, today);

                      return (
                        <div
                          key={item.local_key}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 shadow-2xs"
                        >
                          {setup.mode === 'create_batch' && (
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md">
                                Đầu việc #{idx + 1}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => duplicateItem(item)}
                                  className="px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1"
                                  title="Nhân bản đầu việc này"
                                >
                                  <Copy size={12} /> Nhân bản
                                </button>
                                {setup.items.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeItem(item.local_key)}
                                    className="px-2 py-1 rounded text-xs text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                                  >
                                    <Trash2 size={12} /> Xóa
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <label className="block text-xs font-semibold text-slate-700">
                              Nghiệp vụ
                              <select
                                value={item.action_type}
                                onChange={(e) => updateItem(item.local_key, { action_type: e.target.value })}
                                className={field}
                              >
                                {RECURRING_DOMAINS.map(([key, label]) => (
                                  <option key={key} value={key}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="block text-xs font-semibold text-slate-700">
                              Chu kỳ lặp lại
                              <select
                                value={item.frequency}
                                onChange={(e) =>
                                  updateItem(item.local_key, {
                                    frequency: e.target.value as RecurringFrequency,
                                  })
                                }
                                className={field}
                              >
                                <option value="quarterly">Hằng quý (3 tháng 1 lần)</option>
                                <option value="monthly">Hằng tháng</option>
                                <option value="weekly">Hằng tuần</option>
                                <option value="daily">Hằng ngày</option>
                              </select>
                            </label>

                            {item.frequency === 'monthly' && (
                              <label className="block text-xs font-semibold text-slate-700">
                                Ngày trong tháng (1–31)
                                <input
                                  required
                                  type="number"
                                  min={1}
                                  max={31}
                                  value={item.month_day}
                                  onChange={(e) =>
                                    updateItem(item.local_key, { month_day: Number(e.target.value) })
                                  }
                                  className={field}
                                />
                              </label>
                            )}

                            {item.frequency === 'weekly' && (
                              <label className="block text-xs font-semibold text-slate-700">
                                Thứ trong tuần
                                <select
                                  value={item.week_day}
                                  onChange={(e) =>
                                    updateItem(item.local_key, { week_day: Number(e.target.value) })
                                  }
                                  className={field}
                                >
                                  {WEEK_DAYS.map((day, index) => (
                                    <option key={day} value={index + 1}>
                                      {day}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                          </div>

                          {/* Chi tiết riêng khi chọn Định kỳ Hằng quý: Đầu quý / Giữa quý / Cuối quý + Ngày trong tháng */}
                          {item.frequency === 'quarterly' && (
                            <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 grid grid-cols-1 sm:grid-cols-[1.4fr_0.6fr] gap-3">
                              <label className="block text-xs font-semibold text-indigo-950">
                                Thời điểm thực hiện trong Quý *
                                <select
                                  value={item.quarter_month}
                                  onChange={(e) =>
                                    updateItem(item.local_key, {
                                      quarter_month: Number(e.target.value) as QuarterMonthPosition,
                                    })
                                  }
                                  className={field}
                                >
                                  {QUARTER_MONTH_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="block text-xs font-semibold text-indigo-950">
                                Ngày trong tháng (1–31) *
                                <input
                                  required
                                  type="number"
                                  min={1}
                                  max={31}
                                  value={item.month_day}
                                  onChange={(e) =>
                                    updateItem(item.local_key, { month_day: Number(e.target.value) })
                                  }
                                  className={field}
                                />
                              </label>
                            </div>
                          )}

                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                              <label className="text-xs font-semibold text-slate-700">
                                Nội dung công việc *
                              </label>
                              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                                <span className="text-slate-400">Chèn biến:</span>
                                {['{{thang}}', '{{quy}}', '{{quy_truoc}}', '{{nam}}', '{{nam_quy_truoc}}', '{{ngay}}'].map(
                                  (token) => (
                                    <button
                                      key={token}
                                      type="button"
                                      onClick={() =>
                                        updateItem(item.local_key, {
                                          content: `${item.content}${item.content && !item.content.endsWith(' ') ? ' ' : ''}${token}`,
                                        })
                                      }
                                      className="px-1.5 py-0.2 bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-800 rounded font-mono"
                                    >
                                      {token}
                                    </button>
                                  ),
                                )}
                              </div>
                            </div>
                            <textarea
                              required
                              maxLength={2000}
                              rows={2}
                              value={item.content}
                              onChange={(e) => updateItem(item.local_key, { content: e.target.value })}
                              placeholder="VD: Kê khai thuế GTGT Quý {{quy_truoc}}/{{nam_quy_truoc}}"
                              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <label className="block text-xs font-semibold text-slate-700">
                              Bắt đầu từ ngày
                              <input
                                required
                                type="date"
                                min={setup.mode === 'edit_single' ? undefined : today}
                                value={item.start_on}
                                onChange={(e) => updateItem(item.local_key, { start_on: e.target.value })}
                                className={field}
                              />
                            </label>
                            <label className="block text-xs font-semibold text-slate-700">
                              Kết thúc ngày (tùy chọn)
                              <input
                                type="date"
                                min={item.start_on}
                                value={item.end_on}
                                onChange={(e) => updateItem(item.local_key, { end_on: e.target.value })}
                                className={field}
                              />
                            </label>
                            <label className="block text-xs font-semibold text-slate-700">
                              Ghi chú mẫu (tùy chọn)
                              <input
                                type="text"
                                maxLength={5000}
                                value={item.notes}
                                onChange={(e) => updateItem(item.local_key, { notes: e.target.value })}
                                placeholder="Lưu ý kèm theo..."
                                className={field}
                              />
                            </label>
                          </div>

                          {/* Xem trước kỳ chạy tiếp theo */}
                          <div className="bg-blue-50/70 border border-blue-100 rounded-lg px-3 py-2 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
                            <span>
                              <strong>
                                {existingRowForEdit && !existingRowForEdit.is_active
                                  ? 'Đang tạm dừng'
                                  : setup.mode === 'edit_single'
                                    ? 'Kỳ tiếp theo'
                                    : 'Kỳ tạo đầu tiên'}
                                :
                              </strong>{' '}
                              {previewNext ? recurringDateLabel(previewNext) : 'Không có kỳ trong khoảng ngày đã chọn'}
                            </span>
                            {previewNext && item.content.trim() && (
                              <span className="text-blue-800 italic truncate max-w-full">
                                → “{renderRecurringContent(item.content, previewNext)}”
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {setup.mode === 'create_batch' && (
                    <button
                      type="button"
                      onClick={addBlankItem}
                      className="w-full py-2.5 rounded-xl border-2 border-dashed border-blue-200 hover:border-blue-400 hover:bg-blue-50/50 text-blue-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                    >
                      <Plus size={15} /> Thêm một công việc định kỳ nữa vào cùng lượt này
                    </button>
                  )}
                </div>
              </fieldset>

              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  {formError ? (
                    <p role="alert" className="text-red-700 font-semibold">
                      {formError}
                    </p>
                  ) : setup.mode === 'create_batch' ? (
                    <span className="text-slate-600 tabular-nums">
                      Tổng cộng sẽ lưu:{' '}
                      <strong className="text-slate-900">
                        {formatVnNumber(setup.items.length)} đầu việc × {formatVnNumber(setup.client_ids.length)} công ty ={' '}
                        {formatVnNumber(setup.items.length * setup.client_ids.length)} lịch định kỳ
                      </strong>
                    </span>
                  ) : (
                    <span className="text-slate-500">Sửa lịch chỉ áp dụng cho các kỳ tạo về sau.</span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 ml-auto">
                  <button
                    disabled={saving}
                    type="button"
                    onClick={() => setSetup(null)}
                    className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-xs sm:text-sm font-medium text-slate-700"
                  >
                    Hủy
                  </button>
                  <button
                    disabled={saving}
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs sm:text-sm font-semibold shadow-2xs disabled:opacity-50 tabular-nums"
                  >
                    {saving
                      ? 'Đang lưu…'
                      : setup.mode === 'edit_single'
                        ? 'Lưu thay đổi'
                        : `Lưu ${formatVnNumber(setup.items.length)} việc cho ${formatVnNumber(setup.client_ids.length)} công ty`}
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
