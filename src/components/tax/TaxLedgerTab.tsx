import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, Eye, FileCode2, Printer, Save, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { readCachedProfile } from '../../lib/profile';
import { formatVnMoney, parseTaxXmlString, previousPeriodKey } from '../../lib/taxXmlParser';
import type { ParsedTaxXml } from '../../lib/taxXmlParser';
import { buildTaxDeclarationHtml, printTaxDeclarationPdf } from '../../lib/taxXmlPdf';
import { deleteTaxDeclaration, loadTaxDeclarations, saveTaxDeclaration } from '../../lib/taxAccounting';
import type { TaxClientOption, TaxDeclarationRecord } from '../../lib/taxAccounting';
import { followupKindLabel } from '../../lib/paymentFollowups';
import { vietnamToday } from '../../lib/recurringTasks';

interface TaxLedgerTabProps {
  clients: TaxClientOption[];
  selectedClientId: string;
}

export default function TaxLedgerTab({ clients, selectedClientId }: TaxLedgerTabProps) {
  const [profile] = useState(readCachedProfile);
  const [records, setRecords] = useState<TaxDeclarationRecord[]>([]);
  const [localOnly, setLocalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [parsed, setParsed] = useState<ParsedTaxXml | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ParsedTaxXml | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [search, setSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await loadTaxDeclarations();
      setRecords(res.rows);
      setLocalOnly(res.localOnly);
    } catch (err: any) {
      setError(err?.message || 'Chưa tải được sổ nghĩa vụ thuế.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleXmlFile = async (file?: File | null) => {
    if (!file) return;
    setError('');
    setMessage('');
    try {
      const text = await file.text();
      const result = parseTaxXmlString(text, file.name);
      setParsed(result);
      setNoteInput('');
      setMessage(`Đã đọc thành công tờ khai ${result.formCode} — ${result.companyName || result.taxCode} (Kỳ ${result.periodLabel || result.periodKey}).`);
    } catch (err: any) {
      setError(err?.message || 'Không đọc được file XML.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Kiểm tra lệch chỉ tiêu [22] kỳ này với chỉ tiêu [43] kỳ trước trong sổ
  const carryForwardWarning = useMemo(() => {
    if (!parsed || parsed.taxKind !== 'thue_gtgt' || parsed.carriedForwardIn === null) return '';
    const prevKey = previousPeriodKey(parsed.periodKey);
    if (!prevKey) return '';
    const prevRow = records.find(
      r => r.tax_code === parsed.taxCode && r.tax_kind === 'thue_gtgt' && r.period_key === prevKey
    );
    if (!prevRow || prevRow.carried_forward_out === null) return '';
    if (prevRow.carried_forward_out !== parsed.carriedForwardIn) {
      const diff = parsed.carriedForwardIn - prevRow.carried_forward_out;
      return `Cảnh báo lệch chuyển kỳ: Chỉ tiêu [22] kỳ ${parsed.periodKey} là ${formatVnMoney(parsed.carriedForwardIn)} đ, trong khi chỉ tiêu [43] kỳ trước (${prevKey}) là ${formatVnMoney(prevRow.carried_forward_out)} đ (chênh ${formatVnMoney(diff)} đ).`;
    }
    return '';
  }, [parsed, records]);

  const matchedClient = useMemo(() => {
    if (!parsed) return null;
    const cleanTax = parsed.taxCode.replace(/\s+/g, '');
    return clients.find(c => c.tax_code?.replace(/\s+/g, '') === cleanTax) || null;
  }, [parsed, clients]);

  const handleSaveToLedger = async () => {
    if (!parsed || saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const record: TaxDeclarationRecord = {
        id: crypto.randomUUID(),
        client_id: matchedClient?.id || selectedClientId || null,
        client_name: matchedClient?.name || parsed.companyName || 'Chưa rõ tên công ty',
        tax_code: parsed.taxCode || matchedClient?.tax_code || '',
        form_code: parsed.formCode,
        form_name: parsed.formName,
        tax_kind: parsed.taxKind,
        declaration_type: parsed.declarationType,
        supplement_number: parsed.supplementNumber,
        period_key: parsed.periodKey,
        period_label: parsed.periodLabel || parsed.periodKey,
        revenue: parsed.revenue,
        input_tax: parsed.inputTax,
        output_tax: parsed.outputTax,
        carried_forward_in: parsed.carriedForwardIn,
        carried_forward_out: parsed.carriedForwardOut,
        payable_amount: parsed.payableAmount,
        nsnn_sub_item: parsed.nsnnSubItem,
        status: parsed.payableAmount && parsed.payableAmount > 0 ? 'submitted' : 'paid',
        source_filename: parsed.fileName,
        notes: noteInput.trim(),
        parsed_json: parsed,
        created_by: profile.fullName || 'Nhân viên',
        created_at: new Date().toISOString(),
      };
      const res = await saveTaxDeclaration(record);
      setLocalOnly(res.localOnly);
      setMessage(res.localOnly
        ? 'Đã lưu tờ khai vào sổ nghĩa vụ thuế (lưu cục bộ trên trình duyệt — chạy supabase-tax-accounting-migration.sql để đồng bộ toàn công ty).'
        : 'Đã lưu tờ khai vào Sổ nghĩa vụ thuế thành công!');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được vào sổ nghĩa vụ thuế.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePaymentFollowup = async (row: {
    client_id: string | null;
    tax_kind: TaxDeclarationRecord['tax_kind'];
    period_label: string;
    payable_amount: number | null;
    nsnn_sub_item: string;
  }) => {
    if (!profile.id) return setError('Hãy thiết lập hồ sơ nhân viên trước.');
    if (!row.client_id) return setError('Khách hàng trên tờ khai chưa khớp danh sách khách hàng của bạn (kiểm tra MST).');
    if (!row.payable_amount || row.payable_amount <= 0) return setError('Tờ khai này không phát sinh số thuế phải nộp.');
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const today = vietnamToday();
      const result = await supabase.rpc('save_payment_followup', {
        p_staff_id: profile.id,
        p_request_id: crypto.randomUUID(),
        p_action: 'save',
        p_record: {
          id: crypto.randomUUID(),
          version: 0,
          client_id: row.client_id,
          kind: row.tax_kind,
          period: `Kỳ ${row.period_label}`,
          amount: String(Math.round(row.payable_amount)),
          due_on: today,
          next_reminder_on: today,
          notes: `Tự động tạo từ tờ khai XML · Mã tiểu mục NSNN gợi ý: ${row.nsnn_sub_item}`,
          event_note: 'Tạo từ Sổ nghĩa vụ thuế (XML)',
        },
      });
      if (result.error) throw result.error;
      window.dispatchEvent(new Event('taskflow-payment-followups-changed'));
      setMessage('Đã tạo khoản nhắc đóng tiền thuế ở tab "Nhắc đóng thuế" kèm mã tiểu mục NSNN!');
    } catch (err: any) {
      setError(err?.message || 'Chưa tạo được khoản nhắc đóng thuế.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Xóa bản ghi tờ khai này khỏi Sổ nghĩa vụ thuế?')) return;
    try {
      await deleteTaxDeclaration(id);
      setRecords(prev => prev.filter(r => r.id !== id));
    } catch (err: any) {
      setError(err?.message || 'Không xóa được bản ghi.');
    }
  };

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(r => {
      if (selectedClientId && r.client_id && r.client_id !== selectedClientId) return false;
      if (!q) return true;
      return (
        r.client_name.toLowerCase().includes(q) ||
        r.tax_code.toLowerCase().includes(q) ||
        r.form_code.toLowerCase().includes(q) ||
        r.period_label.toLowerCase().includes(q)
      );
    });
  }, [records, selectedClientId, search]);

  const previewHtml = useMemo(() => (previewDoc ? buildTaxDeclarationHtml(previewDoc) : ''), [previewDoc]);

  return (
    <div className="space-y-5">
      {localOnly && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3.5 text-xs">
          <strong>Chế độ lưu tạm trên trình duyệt:</strong> Quản trị viên hãy chạy file <code className="font-mono bg-white px-1.5 py-0.5 rounded border">supabase-tax-accounting-migration.sql</code> trong Supabase SQL Editor để đồng bộ dữ liệu Sổ thuế giữa các nhân viên.
        </div>
      )}

      {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm">{error}</p>}
      {message && <p role="status" className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-lg text-sm">{message}</p>}

      {/* KHU VỰC ĐỌC FILE XML HTKK / eTax & XEM PDF THAY iTaxViewer */}
      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
              <FileCode2 size={20} className="text-blue-600" />
              Đọc tờ khai XML (HTKK / eTax) & Xuất PDF thay iTaxViewer
            </h2>
            <p className="text-xs text-gray-500 mt-1">
              Hỗ trợ 01/GTGT, 04/GTGT, 05/KK-TNCN, 03/TNDN, 01/LPMB, 01/CNKD... Đọc tức thì trên trình duyệt, không cần cài iTaxViewer.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            hidden
            onChange={e => void handleXmlFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm"
          >
            <Upload size={16} /> Chọn file tờ khai XML
          </button>
        </div>

        <div
          onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={e => {
            e.preventDefault();
            setIsDragging(false);
            void handleXmlFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition ${
            isDragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-50/70 hover:border-blue-400'
          }`}
        >
          <p className="text-sm font-medium text-gray-700">Kéo thả file <code className="font-mono text-blue-700">.xml</code> tờ khai thuế vào đây hoặc bấm để chọn file</p>
          <p className="text-xs text-gray-500 mt-1">Tự động bóc tách chỉ tiêu, kiểm tra lệch khấu trừ kỳ trước [22] vs [43] và tạo bản in PDF chuẩn A4</p>
        </div>

        {parsed && (
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap justify-between items-start gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-600 text-white">{parsed.formCode}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white border border-blue-200 text-blue-800">
                    Kỳ {parsed.periodLabel || parsed.periodKey}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700">
                    {parsed.declarationType === 'supplement' ? `Bổ sung lần ${parsed.supplementNumber || 1}` : 'Tờ khai chính thức'}
                  </span>
                  {parsed.signature && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 size={12} /> Có chữ ký số
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-gray-900 mt-2">{parsed.companyName || 'Chưa có tên công ty'}</h3>
                <p className="text-xs text-gray-600">
                  MST: <strong className="font-mono">{parsed.taxCode || '—'}</strong> · {parsed.formName}
                  {matchedClient && <span className="ml-2 text-emerald-700 font-semibold">✓ Khớp khách hàng trong hệ thống</span>}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(parsed)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-blue-50 text-blue-700 border border-blue-300 rounded-lg text-xs font-semibold"
                >
                  <Eye size={15} /> Xem bản PDF chuẩn A4
                </button>
                <button
                  type="button"
                  onClick={() => printTaxDeclarationPdf(parsed)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold"
                >
                  <Printer size={15} /> Xuất / In PDF
                </button>
              </div>
            </div>

            {carryForwardWarning && (
              <div className="flex items-start gap-2 bg-rose-50 border border-rose-300 text-rose-800 p-3 rounded-lg text-xs font-medium">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{carryForwardWarning}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="bg-white rounded-lg p-2.5 border border-gray-200">
                <p className="text-[11px] text-gray-500">Doanh thu [34]</p>
                <p className="font-bold text-sm text-gray-800 mt-0.5">{formatVnMoney(parsed.revenue)}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-200">
                <p className="text-[11px] text-gray-500">Thuế đầu vào [25]</p>
                <p className="font-bold text-sm text-gray-800 mt-0.5">{formatVnMoney(parsed.inputTax)}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-200">
                <p className="text-[11px] text-gray-500">Thuế đầu ra [35]</p>
                <p className="font-bold text-sm text-gray-800 mt-0.5">{formatVnMoney(parsed.outputTax)}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-200">
                <p className="text-[11px] text-gray-500">Khấu trừ kỳ trước [22]</p>
                <p className="font-bold text-sm text-blue-700 mt-0.5">{formatVnMoney(parsed.carriedForwardIn)}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-emerald-200">
                <p className="text-[11px] text-emerald-700">Chuyển kỳ sau [43]</p>
                <p className="font-bold text-sm text-emerald-700 mt-0.5">{formatVnMoney(parsed.carriedForwardOut)}</p>
              </div>
              <div className={`rounded-lg p-2.5 border ${parsed.payableAmount && parsed.payableAmount > 0 ? 'bg-rose-50 border-rose-300' : 'bg-white border-gray-200'}`}>
                <p className="text-[11px] text-rose-700 font-medium">Thuế phải nộp [40]</p>
                <p className="font-bold text-sm text-rose-700 mt-0.5">{formatVnMoney(parsed.payableAmount)}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-blue-200/70">
              <div className="flex-1 min-w-52">
                <input
                  type="text"
                  value={noteInput}
                  onChange={e => setNoteInput(e.target.value)}
                  placeholder="Ghi chú thêm cho kỳ tờ khai này (VD: Đã nộp TB01, đã đối chiếu HĐĐT)..."
                  className="w-full px-3 py-2 text-xs bg-white border border-gray-300 rounded-lg"
                />
                <p className="text-[11px] text-gray-500 mt-1">Tiểu mục NSNN gợi ý: <strong>{parsed.nsnnSubItemLabel}</strong></p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveToLedger()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                >
                  <Save size={15} /> Lưu vào Sổ nghĩa vụ thuế
                </button>
                {parsed.payableAmount && parsed.payableAmount > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleCreatePaymentFollowup({
                      client_id: matchedClient?.id || selectedClientId || null,
                      tax_kind: parsed.taxKind,
                      period_label: parsed.periodLabel || parsed.periodKey,
                      payable_amount: parsed.payableAmount,
                      nsnn_sub_item: parsed.nsnnSubItem,
                    })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    <BellRing size={15} /> Tạo nhắc đóng thuế
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* DANH SÁCH SỔ NGHĨA VỤ THUẾ ĐÃ LƯU */}
      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-base font-bold text-gray-800">Sổ nghĩa vụ thuế theo kỳ ({filteredRecords.length})</h2>
            <p className="text-xs text-gray-500">Lưu trữ tờ khai đã đọc, đối chiếu số thuế khấu trừ chuyển kỳ và xem/xuất lại bản PDF bất cứ lúc nào.</p>
          </div>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Tìm theo tên công ty, MST, mã tờ khai, kỳ..."
            className="w-full sm:w-72 px-3 py-2 border border-gray-300 rounded-lg text-xs"
          />
        </div>

        {loading ? (
          <p className="text-sm text-gray-500 py-6 text-center">Đang tải sổ nghĩa vụ thuế...</p>
        ) : filteredRecords.length === 0 ? (
          <p className="text-sm text-gray-500 py-8 text-center bg-gray-50 rounded-lg border border-dashed">
            Chưa có tờ khai nào trong sổ. Hãy tải lên file XML ở khung phía trên để xem PDF và lưu vào sổ.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b text-gray-600 uppercase">
                  <th className="py-2.5 px-3">Khách hàng / MST</th>
                  <th className="py-2.5 px-3">Loại tờ khai & Kỳ</th>
                  <th className="py-2.5 px-3 text-right">Doanh thu</th>
                  <th className="py-2.5 px-3 text-right">Khấu trừ [22] → [43]</th>
                  <th className="py-2.5 px-3 text-right">Phải nộp [40]</th>
                  <th className="py-2.5 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRecords.map(row => (
                  <tr key={row.id} className="hover:bg-gray-50/80">
                    <td className="py-3 px-3">
                      <p className="font-bold text-gray-900">{row.client_name}</p>
                      <p className="text-[11px] text-gray-500 font-mono">MST: {row.tax_code || '—'}</p>
                      {row.notes && <p className="text-[11px] text-gray-600 mt-0.5">{row.notes}</p>}
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">{row.form_code}</span>
                      <span className="ml-1.5 font-semibold text-gray-800">{row.period_label}</span>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {followupKindLabel(row.tax_kind)} · {row.declaration_type === 'supplement' ? `BS lần ${row.supplement_number}` : 'Chính thức'} · Tiểu mục {row.nsnn_sub_item}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">{formatVnMoney(row.revenue)}</td>
                    <td className="py-3 px-3 text-right font-mono">
                      <span className="text-gray-500">{formatVnMoney(row.carried_forward_in)}</span>
                      <span className="mx-1 text-gray-400">→</span>
                      <strong className="text-emerald-700">{formatVnMoney(row.carried_forward_out)}</strong>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <strong className={row.payable_amount && row.payable_amount > 0 ? 'text-rose-700' : 'text-gray-500'}>
                        {formatVnMoney(row.payable_amount)}
                      </strong>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {row.parsed_json && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(row.parsed_json!)}
                              className="p-1.5 rounded border border-blue-200 text-blue-700 hover:bg-blue-50"
                              title="Xem bản PDF"
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => printTaxDeclarationPdf(row.parsed_json!)}
                              className="p-1.5 rounded border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                              title="Xuất / In PDF"
                            >
                              <Printer size={14} />
                            </button>
                          </>
                        )}
                        {row.payable_amount && row.payable_amount > 0 && row.client_id && (
                          <button
                            type="button"
                            onClick={() => void handleCreatePaymentFollowup(row)}
                            className="p-1.5 rounded border border-amber-200 text-amber-700 hover:bg-amber-50"
                            title="Tạo nhắc đóng tiền thuế"
                          >
                            <BellRing size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(row.id)}
                          className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                          title="Xóa bản ghi"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL XEM TRƯỚC BẢN PDF CHUẨN A4 (THAY THẾ iTaxViewer) */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[92vh] flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b bg-gray-50">
              <div>
                <h3 className="font-bold text-gray-800 text-sm">
                  Xem tờ khai chuẩn A4 — {previewDoc.formCode} ({previewDoc.periodLabel || previewDoc.periodKey})
                </h3>
                <p className="text-xs text-gray-500">{previewDoc.companyName} · MST {previewDoc.taxCode}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printTaxDeclarationPdf(previewDoc)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                >
                  <Printer size={14} /> In / Lưu thành PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600"
                  aria-label="Đóng xem trước"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <iframe
              title="Xem trước tờ khai thuế PDF"
              srcDoc={previewHtml}
              className="flex-1 w-full bg-gray-100 border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}
