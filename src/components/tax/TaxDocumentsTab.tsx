import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCopy, FileCheck2, Save } from 'lucide-react';
import { readCachedProfile } from '../../lib/profile';
import {
  DOCUMENT_CHECKLIST_ITEMS,
  loadDocumentChecklists,
  saveDocumentChecklist,
} from '../../lib/taxAccounting';
import type { DocItemStatus, TaxClientOption, TaxDocumentChecklist } from '../../lib/taxAccounting';

interface TaxDocumentsTabProps {
  clients: TaxClientOption[];
  selectedClientId: string;
}

function defaultQuarterKey(): string {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${now.getFullYear()}-Q${q}`;
}

export default function TaxDocumentsTab({ clients, selectedClientId }: TaxDocumentsTabProps) {
  const [profile] = useState(readCachedProfile);
  const [periodKey, setPeriodKey] = useState(defaultQuarterKey);
  const [rows, setRows] = useState<TaxDocumentChecklist[]>([]);
  const [localOnly, setLocalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await loadDocumentChecklists(periodKey);
      setRows(res.rows);
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa tải được checklist chứng từ.');
    } finally {
      setLoading(false);
    }
  }, [periodKey]);

  useEffect(() => { void load(); }, [load]);

  const byClient = useMemo(() => {
    const map = new Map<string, TaxDocumentChecklist>();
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

  const getChecklist = (client: TaxClientOption): TaxDocumentChecklist => {
    const existing = byClient.get(client.id);
    if (existing) return existing;
    return {
      id: `${client.id}_${periodKey}`,
      client_id: client.id,
      client_name: client.name,
      tax_code: client.tax_code || '',
      period_key: periodKey,
      items: {},
      notes: '',
      updated_by: profile.fullName || 'Nhân viên',
      updated_at: new Date().toISOString(),
    };
  };

  const cycleStatus = async (client: TaxClientOption, itemKey: string, nextStatus: DocItemStatus) => {
    const current = getChecklist(client);
    const updated: TaxDocumentChecklist = {
      ...current,
      items: { ...current.items, [itemKey]: nextStatus },
      updated_by: profile.fullName || 'Nhân viên',
      updated_at: new Date().toISOString(),
    };
    setRows(prev => [updated, ...prev.filter(r => r.client_id !== client.id)]);
    setSavingId(client.id);
    try {
      const res = await saveDocumentChecklist(updated);
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được trạng thái chứng từ.');
    } finally {
      setSavingId('');
    }
  };

  const updateNote = (client: TaxClientOption, notes: string) => {
    const current = getChecklist(client);
    const updated = { ...current, notes };
    setRows(prev => [updated, ...prev.filter(r => r.client_id !== client.id)]);
  };

  const saveNote = async (client: TaxClientOption) => {
    const current = getChecklist(client);
    setSavingId(client.id);
    try {
      const res = await saveDocumentChecklist({
        ...current,
        updated_by: profile.fullName || 'Nhân viên',
        updated_at: new Date().toISOString(),
      });
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được ghi chú.');
    } finally {
      setSavingId('');
    }
  };

  const copyReminderZalo = async (client: TaxClientOption) => {
    const cl = getChecklist(client);
    const missing = DOCUMENT_CHECKLIST_ITEMS.filter(item => (cl.items[item.key] || 'missing') === 'missing');
    const text = missing.length === 0
      ? `Chào anh/chị công ty ${client.name}, kế toán xác nhận đã nhận đủ chứng từ kỳ ${periodKey}. Cảm ơn anh/chị!`
      : `Chào anh/chị công ty ${client.name} (MST: ${client.tax_code}), để kịp hoàn thiện sổ sách và khai thuế kỳ ${periodKey}, nhờ anh/chị gửi bổ sung giúp kế toán các chứng từ còn thiếu sau:\n${missing.map((m, idx) => `${idx + 1}. ${m.label}`).join('\n')}\nCảm ơn anh/chị!`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(client.id);
      window.setTimeout(() => setCopiedId(''), 2000);
    } catch {
      alert(text);
    }
  };

  const periodOptions = useMemo(() => {
    const y = new Date().getFullYear();
    const list: string[] = [];
    for (const yr of [y, y - 1]) {
      for (let q = 4; q >= 1; q--) list.push(`${yr}-Q${q}`);
      for (let m = 12; m >= 1; m--) list.push(`${yr}-${String(m).padStart(2, '0')}`);
    }
    return list;
  }, []);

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
            <FileCheck2 size={18} className="text-blue-600" />
            Checklist bàn giao & thu thập chứng từ
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">Đánh dấu Đã nhận / Còn thiếu / Không phát sinh và bấm copy tin nhắn Zalo nhắc khách hàng gửi chứng từ.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={periodKey}
            onChange={e => setPeriodKey(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-xs font-semibold bg-white"
          >
            {periodOptions.map(p => (
              <option key={p} value={p}>Kỳ {p}</option>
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
        <p className="text-sm text-gray-500 text-center py-6">Đang tải danh sách chứng từ...</p>
      ) : visibleClients.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-8 bg-white rounded-xl border">Không có khách hàng phù hợp.</p>
      ) : (
        <div className="space-y-4">
          {visibleClients.map(client => {
            const cl = getChecklist(client);
            const applicable = DOCUMENT_CHECKLIST_ITEMS.filter(i => cl.items[i.key] !== 'na');
            const receivedCount = applicable.filter(i => cl.items[i.key] === 'received').length;
            const percent = applicable.length ? Math.round((receivedCount / applicable.length) * 100) : 100;

            return (
              <article key={client.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-3 pb-2 border-b border-gray-100">
                  <div>
                    <h3 className="font-bold text-gray-900 text-sm">{client.name}</h3>
                    <p className="text-xs text-gray-500 font-mono">MST: {client.tax_code || '—'} · Kỳ {periodKey}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${percent === 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {receivedCount}/{applicable.length} chứng từ ({percent}%)
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyReminderZalo(client)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold"
                    >
                      {copiedId === client.id ? <><Check size={13} /> Đã copy tin nhắn!</> : <><ClipboardCopy size={13} /> Copy nhắc khách Zalo</>}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {DOCUMENT_CHECKLIST_ITEMS.map(item => {
                    const st: DocItemStatus = cl.items[item.key] || 'missing';
                    return (
                      <div key={item.key} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-gray-50 border border-gray-100">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-gray-800 truncate" title={item.label}>{item.label}</p>
                          <p className="text-[10px] text-gray-500 truncate">{item.hint}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {([
                            ['received', 'Đủ', 'bg-emerald-600 text-white', 'bg-white text-gray-600 border'],
                            ['missing', 'Thiếu', 'bg-rose-600 text-white', 'bg-white text-gray-600 border'],
                            ['na', 'KPS', 'bg-gray-600 text-white', 'bg-white text-gray-500 border'],
                          ] as const).map(([val, lbl, activeCls, idleCls]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => void cycleStatus(client, item.key, val)}
                              className={`px-2 py-1 rounded text-[11px] font-semibold transition ${st === val ? activeCls : idleCls}`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={cl.notes || ''}
                    onChange={e => updateNote(client, e.target.value)}
                    placeholder="Ghi chú bàn giao (VD: Đã giao bản gốc HĐ ngày 05/04, còn thiếu sao kê BIDV)..."
                    className="flex-1 px-3 py-1.5 border border-gray-300 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingId === client.id}
                    onClick={() => void saveNote(client)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    <Save size={13} /> Lưu ghi chú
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
