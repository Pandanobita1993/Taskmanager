import { supabase } from './supabase';
import type { PaymentKind } from './paymentFollowups';
import type { ParsedTaxXml } from './taxXmlParser';

export interface TaxClientOption {
  id: string;
  name: string;
  tax_code: string;
  contact_name?: string | null;
  contact_phone?: string | null;
}

export interface TaxDeclarationRecord {
  id: string;
  client_id: string | null;
  client_name: string;
  tax_code: string;
  form_code: string;
  form_name: string;
  tax_kind: PaymentKind;
  declaration_type: 'official' | 'supplement';
  supplement_number: number;
  period_key: string;
  period_label: string;
  revenue: number | null;
  input_tax: number | null;
  output_tax: number | null;
  carried_forward_in: number | null;
  carried_forward_out: number | null;
  payable_amount: number | null;
  nsnn_sub_item: string;
  status: 'draft' | 'submitted' | 'paid';
  source_filename: string;
  notes: string;
  parsed_json?: ParsedTaxXml | null;
  created_by: string;
  created_at: string;
}

export type DocItemStatus = 'missing' | 'received' | 'na';

export interface TaxDocumentChecklist {
  id: string;
  client_id: string;
  client_name: string;
  tax_code: string;
  period_key: string;
  items: Record<string, DocItemStatus>;
  notes: string;
  updated_by: string;
  updated_at: string;
}

export interface TaxClosingChecklist {
  id: string;
  client_id: string;
  client_name: string;
  tax_code: string;
  fiscal_year: number;
  items: Record<string, boolean>;
  tndn_estimated_year: number | null;
  tndn_prepaid_q1_q4: number | null;
  notes: string;
  updated_by: string;
  updated_at: string;
}

export type TaxNoticeCategory =
  | 'giai_trinh_hoa_don'
  | 'no_thue'
  | 'thanh_kiem_tra'
  | 'hoan_thue'
  | 'thu_tuc_mst'
  | 'khac';

export type TaxNoticeStatus = 'new' | 'drafting' | 'submitted' | 'resolved';

export interface TaxAuthorityNotice {
  id: string;
  client_id: string;
  client_name: string;
  tax_code: string;
  notice_number: string;
  authority_name: string;
  category: TaxNoticeCategory;
  received_on: string;
  deadline_on: string;
  status: TaxNoticeStatus;
  summary: string;
  resolution_note: string;
  created_by: string;
  updated_at: string;
}

export const DOCUMENT_CHECKLIST_ITEMS: { key: string; label: string; hint: string }[] = [
  { key: 'inv_in', label: 'Hóa đơn GTGT đầu vào', hint: 'Đối chiếu khớp cổng hoadondientu.gdt.gov.vn' },
  { key: 'inv_out', label: 'Hóa đơn GTGT đầu ra', hint: 'Kiểm tra HĐ hủy, thay thế, điều chỉnh' },
  { key: 'bank_stmt', label: 'Sổ phụ / Sao kê ngân hàng', hint: 'Đủ tất cả tài khoản ngân hàng công ty' },
  { key: 'bank_unc', label: 'Ủy nhiệm chi thanh toán không dùng tiền mặt', hint: 'Các hóa đơn đầu vào giá trị lớn cần UNC' },
  { key: 'payroll_bhxh', label: 'Bảng chấm công, bảng lương & BHXH', hint: 'Khớp số liệu đóng BHXH trong kỳ' },
  { key: 'contracts', label: 'Hợp đồng kinh tế, biên bản nghiệm thu', hint: 'Đủ hồ sơ kèm theo hóa đơn dịch vụ/xây dựng' },
  { key: 'inventory', label: 'Bảng nhập - xuất - tồn kho / định mức', hint: 'Kiểm tra âm kho, chênh lệch vật tư' },
  { key: 'tax_receipts', label: 'Giấy nộp tiền NSNN kỳ trước', hint: 'Đối chiếu số thuế đã nộp thực tế' },
  { key: 'utilities', label: 'Hóa đơn điện, nước, thuê văn phòng', hint: 'Chi phí vận hành cố định hàng tháng/quý' },
  { key: 'customs', label: 'Tờ khai hải quan / Xuất nhập khẩu', hint: 'Chọn "Không PS" nếu doanh nghiệp không XNK' },
];

export const CLOSING_CHECKLIST_ITEMS: { key: string; label: string; group: string }[] = [
  { key: 'cash_111', group: 'Sổ sách & Công nợ', label: 'Kiểm tra quỹ tiền mặt (TK 111) không bị âm tại mọi thời điểm' },
  { key: 'bank_112', group: 'Sổ sách & Công nợ', label: 'Đối chiếu số dư cuối năm toàn bộ TK ngân hàng (TK 112) khớp sao kê' },
  { key: 'ar_ap', group: 'Sổ sách & Công nợ', label: 'Đối chiếu công nợ phải thu (131) & phải trả (331), rà soát công nợ treo' },
  { key: 'stock_15x', group: 'Kho & Tài sản', label: 'Kiểm tra hàng tồn kho (152/155/156) không âm kho, khớp kiểm kê' },
  { key: 'assets_211', group: 'Kho & Tài sản', label: 'Kiểm tra bảng khấu hao TSCĐ (211/214) & phân bổ CCDC (242)' },
  { key: 'rev_match', group: 'Đối chiếu Thuế', label: 'Khớp tổng doanh thu Tờ khai GTGT cả năm với Sổ cái TK 511' },
  { key: 'payroll_match', group: 'Đối chiếu Thuế', label: 'Khớp tổng quỹ lương hạch toán với Quyết toán TNCN & Sổ BHXH' },
  { key: 'non_deductible', group: 'Đối chiếu Thuế', label: 'Loại trừ chi phí không được trừ khi tính thuế TNDN (phạt, không HĐ...)' },
  { key: 'tndn_80', group: 'Đối chiếu Thuế', label: 'Kiểm tra quy tắc tạm nộp TNDN 4 quý ≥ 80% tổng thuế TNDN năm' },
  { key: 'related_party', group: 'Đối chiếu Thuế', label: 'Rà soát giao dịch liên kết (NĐ 132) & chi phí lãi vay (nếu có)' },
  { key: 'manager_review', group: 'Hoàn tất & Nộp', label: 'Đã gửi quản lý số liệu duyệt BCTC & Quyết toán trước khi nộp' },
  { key: 'filed_tb01', group: 'Hoàn tất & Nộp', label: 'Đã nộp BCTC, QT TNDN (03/TNDN), QT TNCN (05/QTT-TNCN) & lưu TB01' },
];

export const TAX_NOTICE_CATEGORIES: Record<TaxNoticeCategory, string> = {
  giai_trinh_hoa_don: 'Giải trình hóa đơn / rủi ro',
  no_thue: 'Thông báo nợ thuế / chậm nộp',
  thanh_kiem_tra: 'Thanh tra / Kiểm tra thuế',
  hoan_thue: 'Hồ sơ hoàn thuế',
  thu_tuc_mst: 'Thủ tục 08-MST / Tạm ngừng / Khóa MST',
  khac: 'Công văn / Thông báo khác',
};

export const TAX_NOTICE_STATUSES: Record<TaxNoticeStatus, string> = {
  new: 'Mới nhận',
  drafting: 'Đang soạn giải trình',
  submitted: 'Đã nộp cơ quan thuế',
  resolved: 'Đã hoàn tất',
};

const LOCAL_KEYS = {
  declarations: 'taskflow_tax_declarations_v1',
  documents: 'taskflow_tax_documents_v1',
  closings: 'taskflow_tax_closings_v1',
  notices: 'taskflow_tax_notices_v1',
};

function readLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, rows: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(rows));
  } catch { /* quota fallback */ }
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(error.message || '');
}

export async function loadTaxDeclarations(): Promise<{ rows: TaxDeclarationRecord[]; localOnly: boolean }> {
  const { data, error } = await supabase
    .from('tax_declarations')
    .select('*')
    .order('period_key', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) {
    if (isMissingTableError(error)) {
      return { rows: readLocal<TaxDeclarationRecord>(LOCAL_KEYS.declarations), localOnly: true };
    }
    throw error;
  }
  return { rows: (data || []) as TaxDeclarationRecord[], localOnly: false };
}

export async function saveTaxDeclaration(record: TaxDeclarationRecord): Promise<{ localOnly: boolean }> {
  const { error } = await supabase.from('tax_declarations').upsert(record, { onConflict: 'id' });
  if (error) {
    if (isMissingTableError(error)) {
      const current = readLocal<TaxDeclarationRecord>(LOCAL_KEYS.declarations);
      const next = [record, ...current.filter(r => r.id !== record.id)];
      writeLocal(LOCAL_KEYS.declarations, next);
      return { localOnly: true };
    }
    throw error;
  }
  return { localOnly: false };
}

export async function deleteTaxDeclaration(id: string): Promise<{ localOnly: boolean }> {
  const { error } = await supabase.from('tax_declarations').delete().eq('id', id);
  if (error) {
    if (isMissingTableError(error)) {
      const current = readLocal<TaxDeclarationRecord>(LOCAL_KEYS.declarations);
      writeLocal(LOCAL_KEYS.declarations, current.filter(r => r.id !== id));
      return { localOnly: true };
    }
    throw error;
  }
  return { localOnly: false };
}

export async function loadDocumentChecklists(periodKey: string): Promise<{ rows: TaxDocumentChecklist[]; localOnly: boolean }> {
  const { data, error } = await supabase
    .from('tax_document_checklists')
    .select('*')
    .eq('period_key', periodKey)
    .order('client_name');
  if (error) {
    if (isMissingTableError(error)) {
      return {
        rows: readLocal<TaxDocumentChecklist>(LOCAL_KEYS.documents).filter(r => r.period_key === periodKey),
        localOnly: true,
      };
    }
    throw error;
  }
  return { rows: (data || []) as TaxDocumentChecklist[], localOnly: false };
}

export async function saveDocumentChecklist(record: TaxDocumentChecklist): Promise<{ localOnly: boolean }> {
  const { error } = await supabase.from('tax_document_checklists').upsert(record, { onConflict: 'id' });
  if (error) {
    if (isMissingTableError(error)) {
      const current = readLocal<TaxDocumentChecklist>(LOCAL_KEYS.documents);
      const next = [record, ...current.filter(r => r.id !== record.id)];
      writeLocal(LOCAL_KEYS.documents, next);
      return { localOnly: true };
    }
    throw error;
  }
  return { localOnly: false };
}

export async function loadClosingChecklists(fiscalYear: number): Promise<{ rows: TaxClosingChecklist[]; localOnly: boolean }> {
  const { data, error } = await supabase
    .from('tax_closing_checklists')
    .select('*')
    .eq('fiscal_year', fiscalYear)
    .order('client_name');
  if (error) {
    if (isMissingTableError(error)) {
      return {
        rows: readLocal<TaxClosingChecklist>(LOCAL_KEYS.closings).filter(r => r.fiscal_year === fiscalYear),
        localOnly: true,
      };
    }
    throw error;
  }
  return { rows: (data || []) as TaxClosingChecklist[], localOnly: false };
}

export async function saveClosingChecklist(record: TaxClosingChecklist): Promise<{ localOnly: boolean }> {
  const { error } = await supabase.from('tax_closing_checklists').upsert(record, { onConflict: 'id' });
  if (error) {
    if (isMissingTableError(error)) {
      const current = readLocal<TaxClosingChecklist>(LOCAL_KEYS.closings);
      const next = [record, ...current.filter(r => r.id !== record.id)];
      writeLocal(LOCAL_KEYS.closings, next);
      return { localOnly: true };
    }
    throw error;
  }
  return { localOnly: false };
}

export async function loadTaxNotices(): Promise<{ rows: TaxAuthorityNotice[]; localOnly: boolean }> {
  const { data, error } = await supabase
    .from('tax_authority_notices')
    .select('*')
    .order('deadline_on', { ascending: true });
  if (error) {
    if (isMissingTableError(error)) {
      return { rows: readLocal<TaxAuthorityNotice>(LOCAL_KEYS.notices), localOnly: true };
    }
    throw error;
  }
  return { rows: (data || []) as TaxAuthorityNotice[], localOnly: false };
}

export async function saveTaxNotice(record: TaxAuthorityNotice): Promise<{ localOnly: boolean }> {
  const { error } = await supabase.from('tax_authority_notices').upsert(record, { onConflict: 'id' });
  if (error) {
    if (isMissingTableError(error)) {
      const current = readLocal<TaxAuthorityNotice>(LOCAL_KEYS.notices);
      const next = [record, ...current.filter(r => r.id !== record.id)];
      writeLocal(LOCAL_KEYS.notices, next);
      return { localOnly: true };
    }
    throw error;
  }
  return { localOnly: false };
}

export async function deleteTaxNotice(id: string): Promise<{ localOnly: boolean }> {
  const { error } = await supabase.from('tax_authority_notices').delete().eq('id', id);
  if (error) {
    if (isMissingTableError(error)) {
      const current = readLocal<TaxAuthorityNotice>(LOCAL_KEYS.notices);
      writeLocal(LOCAL_KEYS.notices, current.filter(r => r.id !== id));
      return { localOnly: true };
    }
    throw error;
  }
  return { localOnly: false };
}
