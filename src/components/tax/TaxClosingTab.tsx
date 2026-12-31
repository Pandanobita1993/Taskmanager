import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Save } from 'lucide-react';
import { readCachedProfile } from '../../lib/profile';
import {
  CLOSING_CHECKLIST_ITEMS,
  loadClosingChecklists,
  saveClosingChecklist,
} from '../../lib/taxAccounting';
import type { TaxClientOption, TaxClosingChecklist } from '../../lib/taxAccounting';
import { formatVnMoney } from '../../lib/taxXmlParser';
import { VnMoneyInput } from '../VnMoneyInput';

interface TaxClosingTabProps {
  clients: TaxClientOption[];
  selectedClientId: string;
}

export default function TaxClosingTab({ clients, selectedClientId }: TaxClosingTabProps) {
  const [profile] = useState(readCachedProfile);
  const currentYear = new Date().getFullYear();
  const [fiscalYear, setFiscalYear] = useState(currentYear);
  const [rows, setRows] = useState<TaxClosingChecklist[]>([]);
  const [localOnly, setLocalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await loadClosingChecklists(fiscalYear);
      setRows(res.rows);
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa tải được checklist quyết toán năm.');
    } finally {
      setLoading(false);
    }
  }, [fiscalYear]);

  useEffect(() => { void load(); }, [load]);

  const byClient = useMemo(() => {
    const map = new Map<string, TaxClosingChecklist>();
    rows.forEach(r => map.set(r.client_id, r));
    return map;
  }, [rows]);

  const visibleClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter(c => {
      if (selectedClientId && c.id !== selectedClientId) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || (c.tax_code || '').toLowerCase().includes(q);
    });
  }, [clients, selectedClientId, search]);

  const getClosing = (client: TaxClientOption): TaxClosingChecklist => {
    const existing = byClient.get(client.id);
    if (existing) return existing;
    return {
      id: `${client.id}_${fiscalYear}`,
      client_id: client.id,
      client_name: client.name,
      tax_code: client.tax_code || '',
      fiscal_year: fiscalYear,
      items: {},
      tndn_estimated_year: null,
      tndn_prepaid_q1_q4: null,
      notes: '',
      updated_by: profile.fullName || 'Nhân viên',
      updated_at: new Date().toISOString(),
    };
  };

  const patchClient = (client: TaxClientOption, patch: Partial<TaxClosingChecklist>) => {
    const current = getClosing(client);
    const updated: TaxClosingChecklist = {
      ...current,
      ...patch,
      updated_by: profile.fullName || 'Nhân viên',
      updated_at: new Date().toISOString(),
    };
    setRows(prev => [updated, ...prev.filter(r => r.client_id !== client.id)]);
    return updated;
  };

  const toggleItem = async (client: TaxClientOption, key: string) => {
    const current = getClosing(client);
    const updated = patchClient(client, {
      items: { ...current.items, [key]: !current.items[key] },
    });
    setSavingId(client.id);
    try {
      const res = await saveClosingChecklist(updated);
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được checklist quyết toán.');
    } finally {
      setSavingId('');
    }
  };

  const saveCard = async (client: TaxClientOption) => {
    const current = getClosing(client);
    setSavingId(client.id);
    try {
      const res = await saveClosingChecklist({
        ...current,
        updated_by: profile.fullName || 'Nhân viên',
        updated_at: new Date().toISOString(),
      });
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được dữ liệu quyết toán.');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="space-y-4">
      {localOnly && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs">
          Đang lưu tạm trên trình duyệt. Chạy <code className="font-mono bg-white px-1 rounded border">supabase-tax-accounting-migration.sql</code> để đồng bộ toàn công ty.
        </div>
      )}
      {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm">{error}</p>}

      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
            <ClipboardCheck size={18} className="text-emerald-600" />
            Checklist Đóng sổ & Quyết toán năm {fiscalYear}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Rà soát 12 đầu mục trọng yếu trước khi lập BCTC, quyết toán TNDN/TNCN và tự kiểm tra tỷ lệ tạm nộp TNDN 4 quý ≥ 80%.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={fiscalYear}
            onChange={e => setFiscalYear(Number(e.target.value))}
            className="px-3 py-2 border border-gray-300 rounded-lg text-xs font-semibold bg-white"
          >
            {[currentYear, currentYear - 1, currentYear - 2].map(y => (
              <option key={y} value={y}>Năm tài chính {y}</option>
            ))}
          </select>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Tìm khách hàng, MST..."
            className="px-3 py-2 border border-gray-300 rounded-lg text-xs w-52"
          />
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 text-center py-6">Đang tải dữ liệu quyết toán...</p>
      ) : visibleClients.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-8 bg-white rounded-xl border">Không có khách hàng phù hợp.</p>
      ) : (
        <div className="space-y-4">
          {visibleClients.map(client => {
            const cl = getClosing(client);
            const doneCount = CLOSING_CHECKLIST_ITEMS.filter(i => cl.items[i.key]).length;
            const percent = Math.round((doneCount / CLOSING_CHECKLIST_ITEMS.length) * 100);
            const est = cl.tndn_estimated_year || 0;
            const prepaid = cl.tndn_prepaid_q1_q4 || 0;
            const required80 = Math.round(est * 0.8);
            const shortfall = Math.max(0, required80 - prepaid);

            return (
              <article key={client.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-3 pb-2 border-b border-gray-100">
                  <div>
                    <h3 className="font-bold text-gray-900 text-sm">{client.name}</h3>
                    <p className="text-xs text-gray-500 font-mono">MST: {client.tax_code || '—'} · Năm {fiscalYear}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-32 h-2 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${percent === 100 ? 'bg-emerald-600' : 'bg-blue-600'}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${percent === 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-50 text-blue-700'}`}>
                      {doneCount}/{CLOSING_CHECKLIST_ITEMS.length} ({percent}%)
                    </span>
                  </div>
                </div>

                {/* Theo dõi quy tắc tạm nộp TNDN 80% */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                  <label className="block text-xs">
                    <span className="text-gray-600 font-medium">Ước tính thuế TNDN cả năm (đ)</span>
                    <VnMoneyInput
                      value={cl.tndn_estimated_year ?? ''}
                      onValueChange={raw => patchClient(client, { tndn_estimated_year: raw === '' ? null : Number(raw) })}
                      placeholder="VD: 50.000.000"
                      className="mt-1 w-full px-2.5 py-1.5 border border-gray-300 rounded bg-white text-xs font-mono"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="text-gray-600 font-medium">Đã tạm nộp TNDN 4 quý (đ)</span>
                    <VnMoneyInput
                      value={cl.tndn_prepaid_q1_q4 ?? ''}
                      onValueChange={raw => patchClient(client, { tndn_prepaid_q1_q4: raw === '' ? null : Number(raw) })}
                      placeholder="VD: 40.000.000"
                      className="mt-1 w-full px-2.5 py-1.5 border border-gray-300 rounded bg-white text-xs font-mono"
                    />
                  </label>
                  <div className="text-xs">
                    {est > 0 ? (
                      shortfall > 0 ? (
                        <p className="text-rose-700 font-semibold flex items-start gap-1.5 bg-rose-50 p-2 rounded border border-rose-200">
                          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                          <span>Cần nộp thêm ít nhất <strong>{formatVnMoney(shortfall)} đ</strong> trước 30/01 để đạt mức 80% ({formatVnMoney(required80)} đ).</span>
                        </p>
                      ) : (
                        <p className="text-emerald-700 font-semibold flex items-center gap-1.5 bg-emerald-50 p-2 rounded border border-emerald-200">
                          <CheckCircle2 size={14} /> Đã đạt tỷ lệ tạm nộp ≥ 80% ({Math.round((prepaid / est) * 100)}%).
                        </p>
                      )
                    ) : (
                      <p className="text-gray-500">Nhập ước tính TNDN để kiểm tra ngưỡng 80% (hạn 30/01 năm sau).</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {CLOSING_CHECKLIST_ITEMS.map(item => {
                    const checked = Boolean(cl.items[item.key]);
                    return (
                      <label
                        key={item.key}
                        className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition ${
                          checked ? 'bg-emerald-50/70 border-emerald-200' : 'bg-gray-50/70 border-gray-100 hover:bg-gray-100/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => void toggleItem(client, item.key)}
                          className="mt-0.5 rounded text-emerald-600"
                        />
                        <span className="text-xs">
                          <span className="text-[10px] font-bold uppercase text-gray-400 block">{item.group}</span>
                          <span className={checked ? 'text-emerald-900 font-medium line-through' : 'text-gray-800'}>{item.label}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={cl.notes || ''}
                    onChange={e => patchClient(client, { notes: e.target.value })}
                    placeholder="Ghi chú quyết toán (VD: Còn treo công nợ 131 công ty X, chờ sếp duyệt BCTC)..."
                    className="flex-1 px-3 py-1.5 border border-gray-300 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingId === client.id}
                    onClick={() => void saveCard(client)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    <Save size={13} /> Lưu
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
