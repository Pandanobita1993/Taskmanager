/**
 * Chuẩn hóa hiển thị & nhập số dạng nghìn / triệu / tỷ với dấu chấm (.) phân cách hàng nghìn
 * và dấu phẩy (,) cho phần thập phân (nếu có) theo đúng chuẩn Việt Nam.
 * Không phụ thuộc ngôn ngữ (locale) của hệ điều hành hay trình duyệt.
 */

export function formatVnNumber(
  value: number | string | null | undefined,
  options?: { maxFractionDigits?: number; fallback?: string },
): string {
  const fallback = options?.fallback ?? '0';
  if (value === null || value === undefined || value === '') return fallback;

  const num = typeof value === 'number' ? value : Number(String(value).replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(num)) return fallback;

  const maxFractionDigits = Math.max(0, options?.maxFractionDigits ?? 0);
  const factor = 10 ** maxFractionDigits;
  const rounded = Math.round(num * factor) / factor;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;

  const isNegative = normalized < 0;
  const absStr = maxFractionDigits > 0 ? Math.abs(normalized).toFixed(maxFractionDigits) : String(Math.round(Math.abs(normalized)));
  const [rawInt, rawDec] = absStr.split('.');
  const groupedInt = rawInt.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const trimmedDec = rawDec ? rawDec.replace(/0+$/, '') : '';

  return `${isNegative ? '-' : ''}${groupedInt}${trimmedDec ? `,${trimmedDec}` : ''}`;
}

export function formatVnCurrency(
  value: number | string | null | undefined,
  suffix = 'đ',
  emptyText = '0 đ',
): string {
  if (value === null || value === undefined || value === '') return emptyText;
  const num = typeof value === 'number' ? value : Number(String(value).replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(num)) return emptyText;
  return `${formatVnNumber(num)} ${suffix}`.trim();
}

/**
 * Tách chuỗi người dùng đang gõ thành chuỗi số nguyên chuẩn (chỉ giữ chữ số và dấu âm đầu nếu cho phép).
 */
export function stripToRawInteger(input: string, allowNegative = false, maxDigits = 15): string {
  if (!input) return '';
  const trimmed = input.trim();
  const hasLeadingMinus = allowNegative && trimmed.startsWith('-');
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length > 1) {
    digits = digits.replace(/^0+/, '') || '0';
  }
  if (digits.length > maxDigits) {
    digits = digits.slice(0, maxDigits);
  }
  if (!digits) return hasLeadingMinus ? '-' : '';
  if (digits === '0') return '0';
  return `${hasLeadingMinus ? '-' : ''}${digits}`;
}

/**
 * Hiển thị chuỗi nguyên thô ("1500000" hoặc "-250000") thành dạng có dấu chấm ("1.500.000" / "-250.000")
 * dùng trực tiếp cho ô <input> khi người dùng đang gõ.
 */
export function formatRawIntegerWithDots(raw: string, allowNegative = false, maxDigits = 15): string {
  const clean = stripToRawInteger(raw, allowNegative, maxDigits);
  if (!clean || clean === '-') return clean;
  const isNeg = clean.startsWith('-');
  const digits = isNeg ? clean.slice(1) : clean;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isNeg ? '-' : ''}${grouped}`;
}
