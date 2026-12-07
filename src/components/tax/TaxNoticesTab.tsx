import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Bell, Pencil, Plus, Trash2, X } from 'lucide-react';
import ClientSelect from '../ClientSelect';
import { readCachedProfile } from '../../lib/profile';
import {
  deleteTaxNotice,
  loadTaxNotices,
  saveTaxNotice,
  TAX_NOTICE_CATEGORIES,
  TAX_NOTICE_STATUSES,
} from '../../lib/taxAccounting';
import type {
  TaxAuthorityNotice,
  TaxClientOption,
  TaxNoticeCategory,
  TaxNoticeStatus,
} from '../../lib/taxAccounting';
import { vietnamToday } from '../../lib/recurringTasks';

interface TaxNoticesTabProps {
  clients: TaxClientOption[];
  selectedClientId: string;
}

const inputCls = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';

export default function TaxNoticesTab({ clients, selectedClientId }: TaxNoticesTabProps) {
  const [profile] = useState(readCachedProfile);
  const [notices, setNotices] = useState<TaxAuthorityNotice[]>([]);
  const [localOnly, setLocalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all' | TaxNoticeStatus>('open');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<TaxAuthorityNotice | null>(null);
  const today = vietnamToday();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await loadTaxNotices();
      setNotices(res.rows);
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa tải được sổ công văn cơ quan thuế.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openNew = () => {
    const preClient = clients.find(c => c.id === selectedClientId);
    setEditing({
      id: crypto.randomUUID(),
      client_id: preClient?.id || '',
      client_name: preClient?.name || '',
      tax_code: preClient?.tax_code || '',
      notice_number: '',
      authority_name: 'Chi cục Thuế khu vực',
      category: 'giai_trinh_hoa_don',
      received_on: today,
      deadline_on: today,
      status: 'new',
      summary: '',
      resolution_note: '',
      created_by: profile.fullName || 'Nhân viên',
      updated_at: new Date().toISOString(),
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing || saving) return;
    if (!editing.client_id || !editing.summary.trim()) {
      setError('Vui lòng chọn khách hàng và nhập nội dung công văn / thông báo.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const client = clients.find(c => c.id === editing.client_id);
      const record: TaxAuthorityNotice = {
        ...editing,
        client_name: client?.name || editing.client_name,
        tax_code: client?.tax_code || editing.tax_code,
        updated_at: new Date().toISOString(),
      };
      const res = await saveTaxNotice(record);
      setLocalOnly(res.localOnly);
      setEditing(null);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được công văn thuế.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Xóa công văn / thông báo này khỏi sổ theo dõi?')) return;
    try {
      await deleteTaxNotice(id);
      setNotices(prev => prev.filter(n => n.id !== id));
    } catch (err: any) {
      setError(err?.message || 'Chưa xóa được công văn.');
    }
  };

  const daysUntil = (dateStr: string) => {
    if (!dateStr) return null;
    const d1 = new Date(`${today}T00:00:00Z`).getTime();
    const d2 = new Date(`${dateStr}T00:00:00Z`).getTime();
    return Math.round((d2 - d1) / 86400000);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notices.filter(n => {
      if (selectedClientId && n.client_id !== selectedClientId) return false;
      if (statusFilter === 'open' && n.status === 'resolved') return false;
      if (statusFilter !== 'open' && statusFilter !== 'all' && n.status !== statusFilter) return false;
      if (!q) return true;
      return (
        n.client_name.toLowerCase().includes(q) ||
        n.tax_code.toLowerCase().includes(q) ||
        n.notice_number.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q)
      );
    });
  }, [notices, selectedClientId, statusFilter, search]);

  const urgentCount = useMemo(
    () => notices.filter(n => n.status !== 'resolved' && n.deadline_on && (daysUntil(n.deadline_on) ?? 99) <= 3).length,
    [notices, today]
  );

  return (
    <div className="space-y-4">
      {localOnly && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs">
          Đang lưu tạm trên trình duyệt. Chạy <code className="font-mono bg-white px-1 rounded border">supabase-tax-accounting-migration.sql</code> để đồng bộ toàn công ty.
        </div>
      )}
      {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm">{error}</p>}

      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
            <Bell size={18} className="text-rose-600" />
            Sổ theo dõi Công văn & Thông báo Cơ quan Thuế
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Theo dõi hạn giải trình hóa đơn, thông báo nợ thuế, thanh kiểm tra, hoàn thuế, 08-MST / tạm ngừng / khóa MST.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-sm"
        >
          <Plus size={15} /> Thêm công văn / thông báo
        </button>
      </div>

      {urgentCount > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-900 flex items-center gap-2 font-medium">
          <AlertCircle size={16} className="text-rose-600 shrink-0" />
          Có <strong>{urgentCount} công văn / thông báo thuế</strong> đã quá hạn hoặc sắp đến hạn giải trình trong vòng 3 ngày!
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {([
            ['open', 'Đang xử lý'],
            ['new', 'Mới nhận'],
            ['drafting', 'Đang soạn'],
            ['submitted', 'Đã nộp CQT'],
            ['resolved', 'Đã hoàn tất'],
            ['all', 'Tất cả'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                statusFilter === key ? 'bg-blue-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Tìm theo công ty, số công văn, nội dung..."
          className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs w-full sm:w-64 bg-white"
        />
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 text-center py-6">Đang tải danh sách công văn...</p>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-300 rounded-xl p-8 text-center text-sm text-gray-500">
          Chưa có công văn / thông báo nào trong bộ lọc này.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(n => {
            const diff = daysUntil(n.deadline_on);
            const isOverdue = n.status !== 'resolved' && diff !== null && diff < 0;
            const isSoon = n.status !== 'resolved' && diff !== null && diff >= 0 && diff <= 3;

            return (
              <article
                key={n.id}
                className={`bg-white border rounded-xl p-4 shadow-sm space-y-2.5 ${
                  isOverdue ? 'border-rose-300 bg-rose-50/30' : isSoon ? 'border-amber-300 bg-amber-50/30' : 'border-gray-200'
                }`}
              >
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {TAX_NOTICE_CATEGORIES[n.category]}
                      </span>
                      {n.notice_number && (
                        <span className="font-mono text-xs font-bold text-blue-700">Số: {n.notice_number}</span>
                      )}
                      {isOverdue && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                          Quá hạn {Math.abs(diff!)} ngày
                        </span>
                      )}
                      {isSoon && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                          {diff === 0 ? 'Hạn hôm nay' : `Còn ${diff} ngày`}
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-gray-900 text-sm mt-1.5">{n.client_name}</h3>
                    <p className="text-xs text-gray-500">
                      MST: <span className="font-mono">{n.tax_code || '—'}</span> · {n.authority_name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                      n.status === 'resolved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : n.status === 'submitted'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {TAX_NOTICE_STATUSES[n.status]}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditing(n)}
                      className="p-1.5 rounded border border-gray-200 text-gray-700 hover:bg-gray-50"
                      title="Cập nhật"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(n.id)}
                      className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                      title="Xóa"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-gray-800 whitespace-pre-wrap">{n.summary}</p>
                {n.resolution_note && (
                  <p className="text-xs text-gray-600 bg-gray-50 border-l-4 border-blue-300 pl-3 py-1.5 whitespace-pre-wrap">
                    <strong>Tiến độ / Kết quả:</strong> {n.resolution_note}
                  </p>
                )}
                <div className="flex flex-wrap gap-4 text-[11px] text-gray-500 pt-1 border-t border-gray-100">
                  <span>Ngày nhận: <strong>{n.received_on || '—'}</strong></span>
                  <span>Hạn chót giải trình: <strong className={isOverdue ? 'text-rose-700' : ''}>{n.deadline_on || '—'}</strong></span>
                  <span>Phụ trách: {n.created_by}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL THÊM / SỬA CÔNG VĂN */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-gray-800">Thông tin Công văn / Thông báo Cơ quan Thuế</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-gray-500 hover:text-gray-700">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <label className="block text-xs font-semibold text-gray-700">
                Khách hàng *
                <ClientSelect
                  required
                  value={editing.client_id}
                  onChange={e => setEditing(prev => prev && { ...prev, client_id: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Chọn khách hàng</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id} data-search={c.tax_code}>{c.name}</option>
                  ))}
                </ClientSelect>
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-gray-700">
                  Loại công văn / hồ sơ
                  <select
                    value={editing.category}
                    onChange={e => setEditing(prev => prev && { ...prev, category: e.target.value as TaxNoticeCategory })}
                    className={inputCls}
                  >
                    {Object.entries(TAX_NOTICE_CATEGORIES).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-gray-700">
                  Số công văn / Mã thông báo
                  <input
                    value={editing.notice_number}
                    onChange={e => setEditing(prev => prev && { ...prev, notice_number: e.target.value })}
                    placeholder="VD: 1234/TB-CCT"
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-gray-700">
                  Cơ quan thuế ban hành
                  <input
                    value={editing.authority_name}
                    onChange={e => setEditing(prev => prev && { ...prev, authority_name: e.target.value })}
                    placeholder="VD: Chi cục Thuế KV Cần Thơ"
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs font-semibold text-gray-700">
                  Trạng thái xử lý
                  <select
                    value={editing.status}
                    onChange={e => setEditing(prev => prev && { ...prev, status: e.target.value as TaxNoticeStatus })}
                    className={inputCls}
                  >
                    {Object.entries(TAX_NOTICE_STATUSES).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-gray-700">
                  Ngày nhận
                  <input
                    type="date"
                    value={editing.received_on}
                    onChange={e => setEditing(prev => prev && { ...prev, received_on: e.target.value })}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs font-semibold text-gray-700">
                  Hạn chót giải trình / phản hồi
                  <input
                    type="date"
                    value={editing.deadline_on}
                    onChange={e => setEditing(prev => prev && { ...prev, deadline_on: e.target.value })}
                    className={inputCls}
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-gray-700">
                Nội dung yêu cầu / vướng mắc *
                <textarea
                  required
                  rows={3}
                  value={editing.summary}
                  onChange={e => setEditing(prev => prev && { ...prev, summary: e.target.value })}
                  placeholder="VD: Yêu cầu giải trình 03 hóa đơn đầu vào của NCC rủi ro năm 2025..."
                  className={inputCls}
                />
              </label>

              <label className="block text-xs font-semibold text-gray-700">
                Ghi chú tiến độ / Kết quả giải trình
                <textarea
                  rows={2}
                  value={editing.resolution_note}
                  onChange={e => setEditing(prev => prev && { ...prev, resolution_note: e.target.value })}
                  placeholder="VD: Đã nộp bảng kê + hợp đồng + UNC qua eTax ngày 10/04, chờ CQT phản hồi..."
                  className={inputCls}
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 bg-gray-100 rounded-lg text-xs font-semibold">
                  Hủy
                </button>
                <button disabled={saving} type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold disabled:opacity-50">
                  {saving ? 'Đang lưu...' : 'Lưu công văn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
