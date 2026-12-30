export interface C12Draft {
  period: string | null; unitCode: string | null; opening: number | null; charges: number | null;
  reportedPaid: number | null; reportedClosing: number | null; warnings: string[];
}
export interface PdfTextItem { str: string; transform: number[]; width?: number; height?: number }
const normalizePdfText = (text: string) =>
  text
    // oxlint-disable-next-line eslint/no-control-regex -- BHXH C12 PDFs encode word spaces as U+0003 (ETX)
    .replace(/[\u0000-\u001f\u007f\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f\u3000\ufeff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const folded = (text: string) => normalizePdfText(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
// Only plain integers or complete thousands groups; decimals/rates are not money.
export function parseC12Money(text: string): number | null {
  const value = normalizePdfText(text).replace(/\s/g, '').replace(/(?:đ|₫|dồng|đồng|dong)$/i, '').replace(/^\((.+)\)$/, '-$1').replace(/−/g, '-');
  if (!/^-?(?:\d{1,15}|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)$/.test(value)) return null;
  const number = Number(value.replace(/[.,]/g, ''));
  return Number.isSafeInteger(number) && Math.abs(number) <= 999999999999999 ? number : null;
}
const TOTAL_ROW_RE = /^(?:a\.?\s+ky truoc mang sang|b\.?\s+phat sinh trong ky|c\.?\s+so tien da nop trong ky|d\.?\s+chuyen ky sau)\b/;
export function c12TotalColumnBoundary(items: PdfTextItem[]) {
  const headers = items.filter(item => {
    const clean = folded(item.str).replace(/\s+/g, '');
    return clean === 'cong' || clean === 'tongcong';
  });
  for (const header of [...headers].sort((a, b) => b.transform[4] - a.transform[4])) {
    const center = header.transform[4] + (header.width || 0) / 2;
    const neighbors = items.filter(item => Math.abs(item.transform[5] - header.transform[5]) < 24
      && /bhyt|bhtn|bnn/.test(folded(item.str)) && item.transform[4] < header.transform[4]);
    const previous = neighbors.sort((a, b) => b.transform[4] - a.transform[4])[0];
    if (previous) return (center + previous.transform[4] + (previous.width || 0) / 2) / 2;
  }
  return null;
}
// Keep a missing CỘNG cell unknown rather than taking the last insurance fund.
export function c12TextLines(items: PdfTextItem[], columnBoundary: number | null = c12TotalColumnBoundary(items)) {
  const rows: { y: number; tol: number; items: PdfTextItem[] }[] = [];
  for (const item of [...items].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
    if (!normalizePdfText(item.str)) continue;
    const itemTol = Math.max(3.5, Math.min(6, (item.height || 8) * 0.45));
    let row = rows.find(row => Math.abs(row.y - item.transform[5]) <= Math.max(row.tol, itemTol));
    if (!row) { row = { y: item.transform[5], tol: itemTol, items: [] }; rows.push(row); }
    row.items.push(item);
  }
  return rows.sort((a, b) => b.y - a.y).map(row => {
    const ordered = row.items.sort((a, b) => a.transform[4] - b.transform[4]);
    const text = normalizePdfText(ordered.map(item => item.str).join(' '));
    if (TOTAL_ROW_RE.test(folded(text))) {
      const totalItems = columnBoundary === null ? [] : ordered.filter(item => item.transform[4] + (item.width || 0) / 2 >= columnBoundary && parseC12Money(item.str) !== null);
      if (!totalItems.length) return `${text} [Chưa đọc được cột CỘNG]`;
      const rightMost = totalItems[totalItems.length - 1];
      if (ordered[ordered.length - 1] !== rightMost) return `${text} ${normalizePdfText(rightMost.str)}`;
    }
    return text;
  });
}
export function parseC12Lines(lines: string[]): C12Draft {
  const cleanLines = lines.map(normalizePdfText).filter(Boolean);
  const text = folded(cleanLines.join('\n'));
  const warnings: string[] = [];
  if (!/c\s*12\s*[-–]?\s*ts\b/.test(text)) throw new Error('Không nhận diện được mẫu C12-TS. Hãy chọn đúng C12 PDF có lớp chữ hoặc nhập thủ công.');
  // The reporting month is a heading. Signing dates and coverage notes elsewhere
  // in C12 also contain "tháng ... năm ...", but are not additional periods.
  const periods = cleanLines
    .map(line => folded(line).trim().match(/^(?:ky\s+(?:bao cao|thong bao)\s*:\s*)?thang\s+(\d{1,2})\s+nam\s+(\d{4})\s*$/))
    .filter((match): match is RegExpMatchArray => match !== null)
    .map(match => {
    const month = Number(match[1]); const year = Number(match[2]);
    return month >= 1 && month <= 12 && year >= 1900 && year <= 2200 ? `${year}-${String(month).padStart(2, '0')}` : null;
  }).filter(Boolean);
  const uniquePeriods = [...new Set(periods)];
  if (uniquePeriods.length > 1) throw new Error('File có nhiều kỳ C12 khác nhau. Hãy tách file theo từng kỳ trước khi đọc.');
  const codes = [...text.matchAll(/ma\s+don\s+vi\s*:\s*([a-z0-9]{4,30})\b/g)].map(match => match[1].toUpperCase());
  if (new Set(codes).size > 1) throw new Error('File có nhiều mã đơn vị khác nhau. Hãy tách theo từng khách hàng.');
  function total(label: RegExp) {
    const candidates: number[] = [];
    for (const line of cleanLines) {
      if (!label.test(folded(line))) continue;
      const tail = line.trim().match(/(?:^|\s)(\(?[−-]?\d[\d.,]*\)?)[\s]*(?:đ|₫|dong)?$/i);
      if (tail) {
        const value = parseC12Money(tail[1]);
        if (value !== null) candidates.push(value);
      }
    }
    const unique = [...new Set(candidates)];
    if (unique.length > 1) { warnings.push('Có dòng tổng không thống nhất; cần kiểm tra số trên C12.'); return null; }
    return unique[0] ?? null;
  }
  let reportedClosing = total(/^d\.?\s+chuyen ky sau\b/);
  if (reportedClosing === null) {
    const noteMatch = text.match(/tong\s+so\s+nop\s+thieu\s+(?:la\s*)?(\(?[−-]?\d[\d.,]*\)?)\s*(?:d|₫|dong)?\b/);
    if (noteMatch) {
      const fallback = parseC12Money(noteMatch[1]);
      if (fallback !== null) {
        reportedClosing = fallback;
        warnings.push('Lấy số chuyển kỳ sau từ mục e) cuối thông báo; vui lòng đối chiếu dòng Đ.');
      }
    }
  }
  const result: C12Draft = {
    period: uniquePeriods[0] || null, unitCode: codes[0] || null,
    opening: total(/^a\.?\s+ky truoc mang sang\b/), charges: total(/^b\.?\s+phat sinh trong ky\b/),
    reportedPaid: total(/^c\.?\s+so tien da nop trong ky\b/), reportedClosing, warnings,
  };
  if (result.charges === null) warnings.push('Chưa đọc được tổng phát sinh ở dòng B. Hãy nhập theo C12.');
  if (result.opening === null) warnings.push('Chưa đọc được tổng đầu kỳ ở dòng A; không tự coi là 0.');
  if (!result.period) warnings.push('Chưa xác định được tháng C12. Hãy chọn đúng kỳ.');
  if (!result.unitCode) warnings.push('Chưa xác định được mã đơn vị. Hãy kiểm tra khách hàng.');
  return result;
}
