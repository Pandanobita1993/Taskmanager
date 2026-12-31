import type { PaymentKind } from './paymentFollowups';

export interface TaxIndicatorRow {
  code: string;
  label: string;
  value: number | string | boolean | null;
  secondaryCode?: string;
  secondaryValue?: number | string | null;
  section?: string;
  highlight?: boolean;
}

export interface TaxAppendixSection {
  title: string;
  rows: { key: string; label: string; value: string }[];
}

export interface ParsedTaxXml {
  fileName: string;
  formCode: string;
  formName: string;
  formCircular: string;
  xmlVersion: string;
  declarationType: 'official' | 'supplement';
  supplementNumber: number;
  periodType: 'M' | 'Q' | 'Y' | 'D' | string;
  periodLabel: string;
  periodKey: string;
  periodFrom: string;
  periodTo: string;
  preparedDate: string;
  taxCode: string;
  companyName: string;
  address: string;
  district: string;
  province: string;
  phone: string;
  email: string;
  taxAuthorityCode: string;
  taxAuthorityName: string;
  taxKind: PaymentKind;
  nsnnSubItem: string;
  nsnnSubItemLabel: string;
  revenue: number | null;
  inputTax: number | null;
  outputTax: number | null;
  carriedForwardIn: number | null;
  carriedForwardOut: number | null;
  payableAmount: number | null;
  noActivity: boolean;
  indicators: TaxIndicatorRow[];
  appendices: TaxAppendixSection[];
  signature: {
    signedBy: string;
    signedAt: string;
    valid: boolean;
  } | null;
  rawSummary: Record<string, string>;
}

const GTGT_01_LABELS: {
  stt: string;
  label: string;
  valTag?: string;
  valCode?: string;
  taxTag?: string;
  taxCode?: string;
  highlight?: boolean;
}[] = [
  { stt: 'A', label: 'Không phát sinh hoạt động mua, bán trong kỳ', valTag: 'ct21', valCode: '[21]' },
  { stt: 'B', label: 'Thuế GTGT còn được khấu trừ kỳ trước chuyển sang', taxTag: 'ct22', taxCode: '[22]', highlight: true },
  { stt: 'C', label: 'Kê khai thuế GTGT phải nộp Ngân sách nhà nước' },
  { stt: 'I', label: 'Hàng hóa, dịch vụ (HHDV) mua vào trong kỳ' },
  { stt: '1', label: 'Giá trị và thuế GTGT của HHDV mua vào', valTag: 'ct23', valCode: '[23]', taxTag: 'ct24', taxCode: '[24]' },
  { stt: '', label: 'Trong đó: HHDV nhập khẩu', valTag: 'ct23a', valCode: '[23a]', taxTag: 'ct24a', taxCode: '[24a]' },
  { stt: '2', label: 'Thuế GTGT của HHDV mua vào được khấu trừ kỳ này', taxTag: 'ct25', taxCode: '[25]', highlight: true },
  { stt: 'II', label: 'Hàng hóa, dịch vụ bán ra trong kỳ' },
  { stt: '1', label: 'HHDV bán ra không chịu thuế GTGT', valTag: 'ct26', valCode: '[26]' },
  { stt: '2', label: 'HHDV bán ra chịu thuế GTGT ([27]=[29]+[30]+[32]+[32a]; [28]=[31]+[33])', valTag: 'ct27', valCode: '[27]', taxTag: 'ct28', taxCode: '[28]' },
  { stt: 'a', label: 'HHDV bán ra chịu thuế suất 0%', valTag: 'ct29', valCode: '[29]' },
  { stt: 'b', label: 'HHDV bán ra chịu thuế suất 5%', valTag: 'ct30', valCode: '[30]', taxTag: 'ct31', taxCode: '[31]' },
  { stt: 'c', label: 'HHDV bán ra chịu thuế suất 10%', valTag: 'ct32', valCode: '[32]', taxTag: 'ct33', taxCode: '[33]' },
  { stt: 'd', label: 'HHDV bán ra không tính thuế', valTag: 'ct32a', valCode: '[32a]' },
  { stt: '3', label: 'Tổng doanh thu và thuế GTGT của HHDV bán ra ([34]=[26]+[27]; [35]=[28])', valTag: 'ct34', valCode: '[34]', taxTag: 'ct35', taxCode: '[35]', highlight: true },
  { stt: 'III', label: 'Thuế GTGT phát sinh trong kỳ ([36]=[35]-[25])', taxTag: 'ct36', taxCode: '[36]' },
  { stt: 'IV', label: 'Điều chỉnh tăng, giảm thuế GTGT còn được khấu trừ của các kỳ trước' },
  { stt: '1', label: 'Điều chỉnh giảm', taxTag: 'ct37', taxCode: '[37]' },
  { stt: '2', label: 'Điều chỉnh tăng', taxTag: 'ct38', taxCode: '[38]' },
  { stt: 'V', label: 'Thuế GTGT nhận bàn giao được khấu trừ trong kỳ', taxTag: 'ct39a', taxCode: '[39a]' },
  { stt: 'VI', label: 'Xác định nghĩa vụ thuế GTGT phải nộp trong kỳ' },
  { stt: '1', label: 'Thuế GTGT phải nộp của hoạt động SXKD trong kỳ', taxTag: 'ct40a', taxCode: '[40a]' },
  { stt: '2', label: 'Thuế GTGT mua vào của dự án đầu tư được bù trừ', taxTag: 'ct40b', taxCode: '[40b]' },
  { stt: '3', label: 'Thuế GTGT còn phải nộp trong kỳ ([40]=[40a]-[40b])', taxTag: 'ct40', taxCode: '[40]', highlight: true },
  { stt: '4', label: 'Thuế GTGT chưa khấu trừ hết kỳ này', taxTag: 'ct41', taxCode: '[41]' },
  { stt: '4.1', label: 'Thuế GTGT đề nghị hoàn', taxTag: 'ct42', taxCode: '[42]' },
  { stt: '4.2', label: 'Thuế GTGT còn được khấu trừ chuyển kỳ sau ([43]=[41]-[42])', taxTag: 'ct43', taxCode: '[43]', highlight: true },
];

const TNCN_05KK_LABELS: Record<string, string> = {
  ct21: 'Tổng số người lao động',
  ct22: 'Cá nhân cư trú có hợp đồng lao động',
  ct23: 'Tổng số cá nhân đã khấu trừ thuế',
  ct24: 'Cá nhân cư trú',
  ct25: 'Cá nhân không cư trú',
  ct26: 'Tổng thu nhập chịu thuế (TNCT) trả cho cá nhân',
  ct27: 'TNCT trả cho cá nhân cư trú',
  ct28: 'TNCT trả cho cá nhân không cư trú',
  ct29: 'Tổng TNCT trả cho cá nhân thuộc diện phải khấu trừ thuế',
  ct30: 'TNCT trả cho cá nhân cư trú phải khấu trừ',
  ct31: 'TNCT trả cho cá nhân không cư trú phải khấu trừ',
  ct32: 'Tổng số thuế TNCN đã khấu trừ',
  ct33: 'Thuế TNCN đã khấu trừ của cá nhân cư trú',
  ct34: 'Thuế TNCN đã khấu trừ của cá nhân không cư trú',
  ct35: 'Tổng TNCT từ tiền phí mua bảo hiểm nhân thọ, bảo hiểm không bắt buộc khác',
  ct36: 'Tổng số thuế TNCN đã khấu trừ trên tiền phí bảo hiểm',
};

function firstText(parent: ParentNode | null | undefined, tagNames: string[]): string {
  if (!parent) return '';
  for (const tag of tagNames) {
    const el = parent.querySelector(tag);
    if (el && el.textContent && el.textContent.trim()) {
      return el.textContent.trim();
    }
    // Fallback case-insensitive / namespace-agnostic search
    const all = parent.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const node = all[i];
      if (node.localName.toLowerCase() === tag.toLowerCase() && node.textContent?.trim()) {
        return node.textContent.trim();
      }
    }
  }
  return '';
}

function findElementByLocalName(parent: ParentNode | null | undefined, localName: string): Element | null {
  if (!parent) return null;
  const target = localName.toLowerCase();
  const all = parent.querySelectorAll('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName.toLowerCase() === target) return all[i];
  }
  return null;
}

function parseVnNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  // HTKK XML stores integer/decimal numbers using standard dot decimal (e.g. 12500000 or 12500000.00)
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function normalizePeriodKey(kieuKy: string, kyKKhai: string, tuNgay: string): string {
  const clean = kyKKhai.trim().toUpperCase();
  const qMatch = clean.match(/^Q?([1-4])[/-](\d{4})$/);
  if (qMatch || kieuKy === 'Q') {
    if (qMatch) return `${qMatch[2]}-Q${qMatch[1]}`;
  }
  const mMatch = clean.match(/^(\d{1,2})[/-](\d{4})$/);
  if (mMatch) {
    return `${mMatch[2]}-${mMatch[1].padStart(2, '0')}`;
  }
  const yMatch = clean.match(/^(\d{4})$/);
  if (yMatch) {
    return `${yMatch[1]}-Y`;
  }
  const dMatch = tuNgay.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (dMatch) {
    return `${dMatch[3]}-${dMatch[2]}`;
  }
  return clean || 'UNKNOWN';
}

export function previousPeriodKey(periodKey: string): string | null {
  const qMatch = periodKey.match(/^(\d{4})-Q([1-4])$/);
  if (qMatch) {
    const year = Number(qMatch[1]);
    const q = Number(qMatch[2]);
    return q === 1 ? `${year - 1}-Q4` : `${year}-Q${q - 1}`;
  }
  const mMatch = periodKey.match(/^(\d{4})-(\d{2})$/);
  if (mMatch) {
    const year = Number(mMatch[1]);
    const m = Number(mMatch[2]);
    return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, '0')}`;
  }
  return null;
}

function detectTaxKindAndSubItem(formCode: string, formName: string): {
  taxKind: PaymentKind;
  nsnnSubItem: string;
  nsnnSubItemLabel: string;
} {
  const hay = `${formCode} ${formName}`.toUpperCase();
  if (hay.includes('GTGT') || formCode === '842' || formCode === '01/GTGT' || formCode === '04/GTGT') {
    return { taxKind: 'thue_gtgt', nsnnSubItem: '1701', nsnnSubItemLabel: '1701 - Thuế GTGT hàng sản xuất, kinh doanh trong nước' };
  }
  if (hay.includes('TNCN') || hay.includes('THU NHẬP CÁ NHÂN') || hay.includes('THU NHAP CA NHAN')) {
    return { taxKind: 'thue_tncn', nsnnSubItem: '1001', nsnnSubItemLabel: '1001 - Thuế TNCN từ tiền lương, tiền công' };
  }
  if (hay.includes('TNDN') || hay.includes('THU NHẬP DOANH NGHIỆP') || hay.includes('THU NHAP DOANH NGHIEP')) {
    return { taxKind: 'thue_tndn', nsnnSubItem: '1052', nsnnSubItemLabel: '1052 - Thuế TNDN của các đơn vị không hạch toán toàn ngành' };
  }
  if (hay.includes('MÔN BÀI') || hay.includes('MON BAI') || hay.includes('LPMB')) {
    return { taxKind: 'thue_khac', nsnnSubItem: '2862', nsnnSubItemLabel: '2862/2863 - Lệ phí môn bài' };
  }
  return { taxKind: 'thue_khac', nsnnSubItem: '1701', nsnnSubItemLabel: 'Thuế khác (kiểm tra tiểu mục NSNN)' };
}

function humanizeXmlTag(tag: string): string {
  const ctMatch = tag.match(/^ct(\d+[a-z]?)$/i);
  if (ctMatch) return `Chỉ tiêu [${ctMatch[1]}]`;
  return tag
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^./, c => c.toUpperCase());
}

export function parseTaxXmlString(xmlText: string, fileName = 'tokhai.xml'): ParsedTaxXml {
  const trimmed = xmlText.replace(/^\uFEFF/, '').trim();
  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('File XML không hợp lệ hoặc bị lỗi định dạng. Vui lòng chọn đúng file XML kết xuất từ HTKK / eTax.');
  }

  const ttinChung = findElementByLocalName(doc, 'TTinChung') || doc;
  const ttinTKhai = findElementByLocalName(ttinChung, 'TTinTKhaiThue') || ttinChung;
  const tkhaiThue = findElementByLocalName(ttinTKhai, 'TKhaiThue') || ttinTKhai;
  const kyNode = findElementByLocalName(tkhaiThue, 'KyKKhaiThue') || tkhaiThue;
  const nntNode = findElementByLocalName(ttinTKhai, 'NNT') || ttinChung;
  const ctNode = findElementByLocalName(doc, 'CTieuTKhaiChinh');

  const formCode = firstText(tkhaiThue, ['maTKhai']) || 'XML';
  const formName = firstText(tkhaiThue, ['tenTKhai']) || `Tờ khai thuế (${formCode})`;
  const formCircular = firstText(tkhaiThue, ['moTaBMau']);
  const xmlVersion = firstText(tkhaiThue, ['pbanTKhaiXML']);
  const loaiTKhai = firstText(tkhaiThue, ['loaiTKhai']).toUpperCase();
  const soLan = Number(firstText(tkhaiThue, ['soLan']) || '0') || 0;
  const periodType = firstText(kyNode, ['kieuKy']).toUpperCase() || '';
  const periodLabel = firstText(kyNode, ['kyKKhai']) || '';
  const periodFrom = firstText(kyNode, ['kyKKhaiTuNgay']);
  const periodTo = firstText(kyNode, ['kyKKhaiDenNgay']);
  const preparedDate = firstText(tkhaiThue, ['ngayLapTKhai']);

  const taxCode = firstText(nntNode, ['mst']);
  const companyName = firstText(nntNode, ['tenNNT']);
  const address = firstText(nntNode, ['dchiNNT']);
  const district = firstText(nntNode, ['tenHuyenNNT']);
  const province = firstText(nntNode, ['tenTinhNNT']);
  const phone = firstText(nntNode, ['dthoaiNNT']);
  const email = firstText(nntNode, ['emailNNT']);
  const taxAuthorityCode = firstText(tkhaiThue, ['maCQTNoiNop', 'maCQT']);
  const taxAuthorityName = firstText(tkhaiThue, ['tenCQTNoiNop', 'tenCQT']);

  const periodKey = normalizePeriodKey(periodType, periodLabel, periodFrom);
  const { taxKind, nsnnSubItem, nsnnSubItemLabel } = detectTaxKindAndSubItem(formCode, formName);

  // Collect all leaf values under CTieuTKhaiChinh
  const rawSummary: Record<string, string> = {};
  if (ctNode) {
    const descendants = ctNode.querySelectorAll('*');
    for (let i = 0; i < descendants.length; i++) {
      const el = descendants[i];
      if (el.children.length === 0) {
        const key = el.localName;
        const val = (el.textContent || '').trim();
        if (val !== '' && !(key in rawSummary)) {
          rawSummary[key] = val;
        }
      }
    }
  }

  const getNum = (tag: string): number | null => parseVnNumber(rawSummary[tag] ?? '');
  const getBool = (tag: string): boolean => {
    const v = (rawSummary[tag] ?? '').toLowerCase();
    return v === 'true' || v === '1' || v === 'x';
  };

  let revenue: number | null = null;
  let inputTax: number | null = null;
  let outputTax: number | null = null;
  let carriedForwardIn: number | null = null;
  let carriedForwardOut: number | null = null;
  let payableAmount: number | null = null;
  let noActivity = false;
  const indicators: TaxIndicatorRow[] = [];

  const is01Gtgt =
    formCode === '842' ||
    formCode.toUpperCase().includes('01/GTGT') ||
    formName.toUpperCase().includes('01/GTGT') ||
    ('ct22' in rawSummary && ('ct40' in rawSummary || 'ct43' in rawSummary));

  const is05Tncn =
    formCode.toUpperCase().includes('05/KK-TNCN') ||
    formName.toUpperCase().includes('05/KK-TNCN') ||
    formCode === '878' ||
    formCode === '877';

  if (is01Gtgt) {
    noActivity = getBool('ct21');
    carriedForwardIn = getNum('ct22');
    inputTax = getNum('ct25') ?? getNum('ct24');
    revenue = getNum('ct34') ?? getNum('ct27');
    outputTax = getNum('ct35') ?? getNum('ct28');
    payableAmount = getNum('ct40') ?? getNum('ct40a');
    carriedForwardOut = getNum('ct43') ?? getNum('ct41');

    for (const row of GTGT_01_LABELS) {
      if (!row.valTag && !row.taxTag) {
        indicators.push({
          code: row.stt,
          label: row.label,
          value: null,
          section: row.stt,
        });
      } else {
        const primaryVal = row.valTag
          ? row.valTag === 'ct21'
            ? getBool('ct21')
            : getNum(row.valTag)
          : null;
        const secondaryVal = row.taxTag ? getNum(row.taxTag) : null;
        indicators.push({
          code: row.valCode || row.stt,
          label: row.label,
          value: primaryVal,
          secondaryCode: row.taxCode,
          secondaryValue: secondaryVal,
          highlight: row.highlight,
        });
      }
    }
  } else if (is05Tncn) {
    revenue = getNum('ct26');
    payableAmount = getNum('ct32') ?? ((getNum('ct33') || 0) + (getNum('ct34') || 0) + (getNum('ct36') || 0));
    Object.entries(TNCN_05KK_LABELS).forEach(([tag, label]) => {
      if (tag in rawSummary) {
        indicators.push({
          code: `[${tag.replace('ct', '')}]`,
          label,
          value: getNum(tag) ?? rawSummary[tag],
          highlight: tag === 'ct26' || tag === 'ct32',
        });
      }
    });
  } else {
    // Generic fallback for 03/TNDN, 04/GTGT, 01/LPMB, 01/CNKD, 05/QTT-TNCN, etc.
    for (const [tag, val] of Object.entries(rawSummary)) {
      const num = parseVnNumber(val);
      const lower = tag.toLowerCase();
      if (payableAmount === null && (lower.includes('phainop') || lower === 'ct40' || lower === 'cte' || lower === 'ctg' || lower === 'tongthue')) {
        payableAmount = num;
      }
      if (revenue === null && (lower.includes('doanhthu') || lower === 'ct34')) {
        revenue = num;
      }
      indicators.push({
        code: tag.startsWith('ct') ? `[${tag.slice(2)}]` : tag,
        label: humanizeXmlTag(tag),
        value: num !== null ? num : val,
        highlight: lower.includes('phainop') || lower.includes('tong'),
      });
    }
  }

  // Extract appendices (<PLuc>)
  const appendices: TaxAppendixSection[] = [];
  const plucNode = findElementByLocalName(doc, 'PLuc');
  if (plucNode) {
    for (let i = 0; i < plucNode.children.length; i++) {
      const child = plucNode.children[i];
      const rows: { key: string; label: string; value: string }[] = [];
      const leaves = child.querySelectorAll('*');
      for (let j = 0; j < leaves.length; j++) {
        const leaf = leaves[j];
        if (leaf.children.length === 0 && leaf.textContent?.trim()) {
          rows.push({
            key: leaf.localName,
            label: humanizeXmlTag(leaf.localName),
            value: leaf.textContent.trim(),
          });
        }
      }
      if (rows.length > 0) {
        appendices.push({
          title: `Phụ lục: ${child.localName}`,
          rows: rows.slice(0, 80),
        });
      }
    }
  }

  // Extract digital signature (<CKyDTu> / <Signature>)
  let signature: ParsedTaxXml['signature'] = null;
  const sigNode = findElementByLocalName(doc, 'CKyDTu') || findElementByLocalName(doc, 'Signature');
  if (sigNode) {
    const subject = firstText(sigNode, ['X509SubjectName', 'tenNguoiKy']);
    const cnMatch = subject.match(/CN=([^,]+)/i);
    const signedBy = cnMatch ? cnMatch[1].trim() : (subject || companyName || 'Chữ ký số điện tử');
    const signedAt = firstText(sigNode, ['SigningTime', 'ngayKy']) || preparedDate;
    if (subject || firstText(sigNode, ['SignatureValue'])) {
      signature = { signedBy, signedAt, valid: true };
    }
  }

  return {
    fileName,
    formCode,
    formName,
    formCircular,
    xmlVersion,
    declarationType: loaiTKhai === 'B' ? 'supplement' : 'official',
    supplementNumber: soLan,
    periodType,
    periodLabel,
    periodKey,
    periodFrom,
    periodTo,
    preparedDate,
    taxCode,
    companyName,
    address,
    district,
    province,
    phone,
    email,
    taxAuthorityCode,
    taxAuthorityName,
    taxKind,
    nsnnSubItem,
    nsnnSubItemLabel,
    revenue,
    inputTax,
    outputTax,
    carriedForwardIn,
    carriedForwardOut,
    payableAmount,
    noActivity,
    indicators,
    appendices,
    signature,
    rawSummary,
  };
}

import { formatVnNumber } from './numberFormat';

export function formatVnMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return formatVnNumber(Math.round(value));
}
