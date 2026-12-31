import React, { useRef } from 'react';
import { formatRawIntegerWithDots, stripToRawInteger } from '../lib/numberFormat';

export interface VnMoneyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  /** Giá trị chuỗi số nguyên thô (VD: "1500000" hoặc "") hoặc số */
  value: string | number | null | undefined;
  /** Trả về chuỗi số nguyên sạch không chứa dấu chấm (VD: "1500000", "-250000", hoặc "") */
  onValueChange: (rawInteger: string) => void;
  allowNegative?: boolean;
  maxDigits?: number;
}

/**
 * Ô nhập số tiền / số lượng chuẩn Việt Nam:
 * - Gõ 1500000 -> tự hiển thị tức thì 1.500.000 (dấu . phân cách hàng nghìn/triệu/tỷ).
 * - Giữ vị trí con trỏ mượt mà khi sửa số ở giữa.
 * - Dữ liệu trả ra (onValueChange) luôn là chuỗi số nguyên sạch ("1500000") để lưu DB / RPC an toàn.
 */
export const VnMoneyInput: React.FC<VnMoneyInputProps> = ({
  value,
  onValueChange,
  allowNegative = false,
  maxDigits = 15,
  className = '',
  placeholder,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const rawString =
    value === null || value === undefined || value === ''
      ? ''
      : typeof value === 'number'
        ? Number.isFinite(value)
          ? String(Math.round(value))
          : ''
        : String(value);

  const displayValue = formatRawIntegerWithDots(rawString, allowNegative, maxDigits);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const typed = el.value;
    const selectionStart = el.selectionStart ?? typed.length;

    // Đếm số ký tự số/dấu âm bên trái con trỏ trước khi format lại
    const leftSlice = typed.slice(0, selectionStart);
    const meaningfulLeftCount = (allowNegative && leftSlice.startsWith('-') ? 1 : 0) + leftSlice.replace(/\D/g, '').length;

    const cleanRaw = stripToRawInteger(typed, allowNegative, maxDigits);
    const nextDisplay = formatRawIntegerWithDots(cleanRaw, allowNegative, maxDigits);
    onValueChange(cleanRaw === '-' ? '-' : cleanRaw);

    requestAnimationFrame(() => {
      const node = inputRef.current;
      if (!node || document.activeElement !== node) return;
      if (meaningfulLeftCount === 0) {
        node.setSelectionRange(0, 0);
        return;
      }
      let seen = 0;
      let nextPos = nextDisplay.length;
      for (let i = 0; i < nextDisplay.length; i++) {
        const ch = nextDisplay[i];
        if ((i === 0 && ch === '-' && allowNegative) || (ch >= '0' && ch <= '9')) {
          seen++;
          if (seen === meaningfulLeftCount) {
            nextPos = i + 1;
            break;
          }
        }
      }
      node.setSelectionRange(nextPos, nextPos);
    });
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      type="text"
      inputMode={allowNegative ? 'text' : 'numeric'}
      autoComplete="off"
      value={displayValue}
      onChange={handleChange}
      placeholder={placeholder}
      className={`tabular-nums ${className}`.trim()}
    />
  );
};
