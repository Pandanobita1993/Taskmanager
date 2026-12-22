export type BusinessDomain = 'ke_toan' | 'bhxh' | 'setup' | 'ra_soat' | 'dau_tu' | 'khac';

export const QUICK_ACCOUNTING_TASKS = [
  'Khai thuế GTGT & TNCN quý',
  'Nhập hóa đơn đầu vào / đầu ra',
  'Nhập sổ phụ ngân hàng & đối chiếu',
  'Lập bảng tính lương & trích nộp bảo hiểm',
  'Lập Báo cáo tài chính & Quyết toán thuế TNDN, TNCN',
  'In và đóng tập chứng từ kế toán',
  'Giải trình kiểm tra thuế / hoàn thuế'
];

export const QUICK_BHXH_TASKS = [
  'Báo tăng lao động tham gia BHXH, BHYT, BHTN',
  'Báo giảm lao động (chấm dứt hợp đồng lao động)',
  'Điều chỉnh mức đóng BHXH / chức danh nghề',
  'Giải quyết chế độ Ốm đau / Thai sản / Dưỡng sức',
  'Cấp mới / Đổi thẻ BHYT / Chốt sổ BHXH',
  'Cấp mã đơn vị BHXH mới thành lập'
];

export const QUICK_SETUP_TASKS = [
  'Đăng ký thành lập Doanh nghiệp mới (GPKD)',
  'Thay đổi nội dung Đăng ký kinh doanh (ĐKKD)',
  'Thành lập Địa điểm kinh doanh / Chi nhánh / VPĐD',
  'Mua mới / Gia hạn Chữ ký số (CKS)',
  'Mua mới / Khởi tạo mẫu Hóa đơn điện tử (HĐĐT)',
  'Đăng ký tài khoản Thuế điện tử (eTax) & Nộp thuế ban đầu',
  'Đăng ký Hộ kinh doanh cá thể'
];

export const QUICK_RA_SOAT_TASKS = [
  'Rà soát hồ sơ sổ sách kế toán các năm cũ',
  'Rà soát đối chiếu hóa đơn GTGT đầu vào / đầu ra',
  'Rà soát tờ khai thuế và BCTC các năm',
  'Rà soát số liệu công nợ, ngân hàng và kho',
  'Rà soát hồ sơ lao động, tiền lương và BHXH',
  'Kiểm tra rủi ro thuế & hoàn thiện chứng từ trước thanh kiểm tra'
];

export const QUICK_DAU_TU_TASKS = [
  'Đăng ký cấp mới Giấy chứng nhận đăng ký đầu tư (IRC)',
  'Điều chỉnh Giấy chứng nhận đăng ký đầu tư (Thay đổi vốn, tiến độ, địa điểm)',
  'Gia hạn thời hạn hoạt động của dự án đầu tư',
  'Thủ tục góp vốn, mua cổ phần, phần vốn góp của nhà đầu tư nước ngoài',
  'Báo cáo định kỳ tình hình thực hiện dự án đầu tư trực tuyến',
  'Chấm dứt hoạt động dự án đầu tư'
];

export const QUICK_AGENCIES = [
  'Sở KH&ĐT Cần Thơ',
  'Sở KH&ĐT TP.HCM',
  'Sở KH&ĐT Hậu Giang',
  'Sở KH&ĐT Vĩnh Long',
  'Sở KH&ĐT Tây Ninh',
  'Ban Quản lý các Khu công nghiệp & Chế xuất (KCN)',
  'Chi cục Thuế khu vực / TP',
  'Cơ quan BHXH Cần Thơ'
];

export const INTERNAL_COMPANY_TAX_CODE = '1101913738';

export const INTERNAL_COMPANY_CLIENT = {
  id: 'internal_an_an',
  name: 'CÔNG TY TNHH DỊCH VỤ KẾ TOÁN AN AN',
  tax_code: INTERNAL_COMPANY_TAX_CODE,
  contact_name: 'Nội bộ công ty',
  contact_phone: '',
  services: ['Kế toán', 'BHXH', 'Setup', 'Rà soát', 'Đầu tư']
};

export function isLegacyPlaceholderInternalClient(
  client?: { tax_code?: string | null } | null
): boolean {
  return (client?.tax_code || '').trim().toUpperCase() === 'NỘI BỘ';
}

export function isInternalCompanyClient(
  client?: { id?: string; name?: string | null; tax_code?: string | null } | null
): boolean {
  if (!client) return false;
  if (client.id === INTERNAL_COMPANY_CLIENT.id) return true;
  const upperName = (client.name || '').toUpperCase();
  const upperTax = (client.tax_code || '').trim().toUpperCase();
  if (upperTax === INTERNAL_COMPANY_TAX_CODE || upperTax === 'NỘI BỘ') return true;
  return upperName.includes('DỊCH VỤ KẾ TOÁN AN AN');
}

/**
 * Loại bỏ bản ghi trùng "MST: NỘI BỘ" khi trong danh sách đã có Công ty TNHH Dịch vụ Kế toán An An thật (MST 1101913738).
 */
export function dedupeInternalCompanyClients<
  T extends { id?: string; name?: string | null; tax_code?: string | null }
>(list: T[]): T[] {
  const realInternal = list.find(
    (c) => isInternalCompanyClient(c) && !isLegacyPlaceholderInternalClient(c) && c.id !== INTERNAL_COMPANY_CLIENT.id
  ) || list.find((c) => isInternalCompanyClient(c) && !isLegacyPlaceholderInternalClient(c));

  if (realInternal) {
    let keptPrimary = false;
    return list.filter((c) => {
      if (!isInternalCompanyClient(c)) return true;
      if (isLegacyPlaceholderInternalClient(c)) return false;
      if (c.id === INTERNAL_COMPANY_CLIENT.id && realInternal.id !== INTERNAL_COMPANY_CLIENT.id) return false;
      if (keptPrimary) return false;
      keptPrimary = true;
      return true;
    });
  }

  let keptFallback = false;
  return list.filter((c) => {
    if (!isInternalCompanyClient(c)) return true;
    if (keptFallback) return false;
    keptFallback = true;
    return true;
  });
}
