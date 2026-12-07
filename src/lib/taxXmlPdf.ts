import type { ParsedTaxXml } from './taxXmlParser';
import { formatVnMoney } from './taxXmlParser';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTaxCodeBoxes(taxCode: string): string {
  const chars = (taxCode || '').replace(/\s+/g, '').split('');
  if (!chars.length) return '<span>—</span>';
  return `<span class="mst-boxes">${chars
    .map(ch => (ch === '-' ? '<span class="mst-dash">-</span>' : `<span class="mst-box">${escapeHtml(ch)}</span>`))
    .join('')}</span>`;
}

function formatCellValue(val: number | string | boolean | null | undefined): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'boolean') return val ? '☑ Có' : '☐ Không';
  if (typeof val === 'number') return formatVnMoney(val);
  return escapeHtml(val);
}

export function buildTaxDeclarationHtml(parsed: ParsedTaxXml): string {
  const isTwoColGtgt = parsed.indicators.some(r => r.secondaryCode);
  const fullAddress = [parsed.address, parsed.district, parsed.province].filter(Boolean).join(', ');
  const docTitle = `ToKhai_${parsed.taxCode || 'MST'}_${parsed.formCode.replace(/[^a-zA-Z0-9_-]/g, '')}_${parsed.periodKey}`;

  const tableRowsHtml = parsed.indicators
    .map(row => {
      if (row.section) {
        const colSpan = isTwoColGtgt ? 6 : 4;
        return `<tr class="section-row"><td class="center bold">${escapeHtml(row.section)}</td><td colspan="${colSpan - 1}" class="bold">${escapeHtml(row.label)}</td></tr>`;
      }
      const cls = row.highlight ? ' class="highlight-row"' : '';
      if (isTwoColGtgt) {
        return `<tr${cls}>
          <td class="center">${escapeHtml(row.code.startsWith('[') ? '' : row.code)}</td>
          <td>${escapeHtml(row.label)}</td>
          <td class="center mono">${escapeHtml(row.code.startsWith('[') ? row.code : '')}</td>
          <td class="right mono">${formatCellValue(row.value)}</td>
          <td class="center mono">${escapeHtml(row.secondaryCode || '')}</td>
          <td class="right mono">${formatCellValue(row.secondaryValue)}</td>
        </tr>`;
      }
      return `<tr${cls}>
        <td class="center mono">${escapeHtml(row.code)}</td>
        <td>${escapeHtml(row.label)}</td>
        <td class="right mono">${formatCellValue(row.value)}</td>
      </tr>`;
    })
    .join('\n');

  const appendicesHtml = parsed.appendices
    .map(app => `
      <div class="appendix-block">
        <h3>${escapeHtml(app.title)}</h3>
        <table>
          <thead><tr><th style="width:35%">Chỉ tiêu</th><th>Giá trị</th></tr></thead>
          <tbody>
            ${app.rows.map(r => `<tr><td>${escapeHtml(r.label)} <span class="muted">(${escapeHtml(r.key)})</span></td><td class="right mono">${escapeHtml(r.value)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `)
    .join('\n');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, Georgia, serif;
      color: #111827;
      font-size: 12.5px;
      line-height: 1.45;
      margin: 0;
      padding: 18px 22px;
      background: #ffffff;
    }
    .header-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 12px;
    }
    .national-header {
      flex: 1;
      text-align: center;
    }
    .national-header .republic {
      font-weight: 700;
      font-size: 13px;
      text-transform: uppercase;
    }
    .national-header .motto {
      font-weight: 700;
      font-size: 12.5px;
      border-bottom: 1px solid #111;
      display: inline-block;
      padding-bottom: 2px;
      margin-top: 2px;
    }
    .form-box {
      width: 215px;
      border: 1px solid #374151;
      padding: 6px 8px;
      font-size: 11px;
      text-align: center;
      line-height: 1.35;
    }
    .form-box .form-code { font-weight: 700; font-size: 12px; }
    .doc-title {
      text-align: center;
      margin: 10px 0 12px;
    }
    .doc-title h1 {
      font-size: 15px;
      text-transform: uppercase;
      margin: 0 0 4px;
    }
    .doc-title .sub {
      font-size: 12.5px;
      font-style: italic;
    }
    .info-box {
      border: 1px solid #d1d5db;
      border-radius: 4px;
      padding: 10px 12px;
      margin-bottom: 12px;
      background: #fafafa;
    }
    .info-row {
      display: flex;
      gap: 8px;
      margin-bottom: 4px;
    }
    .info-row:last-child { margin-bottom: 0; }
    .info-label { font-weight: 700; min-width: 155px; }
    .mst-boxes { display: inline-flex; gap: 2px; align-items: center; }
    .mst-box {
      display: inline-flex;
      width: 18px;
      height: 20px;
      border: 1px solid #374151;
      align-items: center;
      justify-content: center;
      font-family: "Courier New", monospace;
      font-weight: 700;
      font-size: 12px;
      background: #fff;
    }
    .mst-dash { padding: 0 2px; font-weight: 700; }
    .unit-note {
      text-align: right;
      font-style: italic;
      font-size: 11.5px;
      margin-bottom: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    th, td {
      border: 1px solid #374151;
      padding: 4.5px 6px;
      vertical-align: middle;
    }
    th {
      background: #f3f4f6;
      font-weight: 700;
      text-align: center;
      font-size: 11.5px;
    }
    .section-row td {
      background: #f9fafb;
      font-weight: 700;
    }
    .highlight-row td {
      background: #eff6ff;
      font-weight: 700;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .mono { font-family: "Courier New", monospace; }
    .muted { color: #6b7280; font-size: 11px; }
    .footer-sign {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      margin-top: 14px;
      page-break-inside: avoid;
    }
    .sign-left { flex: 1; font-size: 11.5px; color: #374151; }
    .sign-right {
      width: 280px;
      text-align: center;
    }
    .sig-badge {
      margin-top: 8px;
      border: 1.5px solid #16a34a;
      background: #f0fdf4;
      color: #166534;
      padding: 8px 10px;
      text-align: left;
      font-size: 11.5px;
      border-radius: 4px;
    }
    .sig-badge .sig-title { font-weight: 700; margin-bottom: 2px; }
    .appendix-block { margin-top: 16px; page-break-before: auto; }
    .appendix-block h3 { font-size: 13px; margin: 0 0 6px; }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="header-grid">
    <div style="width:120px; font-size:10.5px; color:#4b5563;">
      <div>Nguồn: XML HTKK/eTax</div>
      ${parsed.xmlVersion ? `<div>Phiên bản XML: ${escapeHtml(parsed.xmlVersion)}</div>` : ''}
    </div>
    <div class="national-header">
      <div class="republic">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
      <div class="motto">Độc lập - Tự do - Hạnh phúc</div>
    </div>
    <div class="form-box">
      <div class="form-code">Mẫu số: ${escapeHtml(parsed.formCode)}</div>
      <div>${escapeHtml(parsed.formCircular || 'Ban hành theo Thông tư 80/2021/TT-BTC')}</div>
    </div>
  </div>

  <div class="doc-title">
    <h1>${escapeHtml(parsed.formName)}</h1>
    <div class="sub">
      [01] Kỳ tính thuế: <strong>${escapeHtml(parsed.periodLabel || parsed.periodKey)}</strong>
      ${parsed.periodFrom && parsed.periodTo ? ` (Từ ${escapeHtml(parsed.periodFrom)} đến ${escapeHtml(parsed.periodTo)})` : ''}
    </div>
    <div class="sub">
      ${parsed.declarationType === 'supplement'
        ? `[02] Lần đầu: ☐ &nbsp;&nbsp; [03] Bổ sung lần thứ: <strong>${parsed.supplementNumber || 1}</strong>`
        : '[02] Lần đầu: ☑ &nbsp;&nbsp; [03] Bổ sung lần thứ: [ ]'}
    </div>
  </div>

  <div class="info-box">
    <div class="info-row"><span class="info-label">[04] Người nộp thuế:</span><span class="bold">${escapeHtml(parsed.companyName || '—')}</span></div>
    <div class="info-row"><span class="info-label">[05] Mã số thuế:</span><span>${renderTaxCodeBoxes(parsed.taxCode)}</span></div>
    <div class="info-row"><span class="info-label">Địa chỉ:</span><span>${escapeHtml(fullAddress || '—')}</span></div>
    <div class="info-row"><span class="info-label">Điện thoại / Email:</span><span>${escapeHtml([parsed.phone, parsed.email].filter(Boolean).join(' · ') || '—')}</span></div>
    ${parsed.taxAuthorityName ? `<div class="info-row"><span class="info-label">Cơ quan thuế quản lý:</span><span>${escapeHtml(parsed.taxAuthorityName)} ${parsed.taxAuthorityCode ? `(${escapeHtml(parsed.taxAuthorityCode)})` : ''}</span></div>` : ''}
  </div>

  <div class="unit-note">Đơn vị tiền: Đồng Việt Nam (VNĐ)</div>

  <table>
    <thead>
      ${isTwoColGtgt
        ? `<tr>
            <th style="width:36px">STT</th>
            <th>Chỉ tiêu</th>
            <th style="width:52px">Mã số</th>
            <th style="width:128px">Giá trị HHDV<br/>(chưa có thuế GTGT)</th>
            <th style="width:52px">Mã số</th>
            <th style="width:128px">Thuế GTGT</th>
          </tr>`
        : `<tr>
            <th style="width:85px">Mã số</th>
            <th>Chỉ tiêu</th>
            <th style="width:160px">Số tiền / Giá trị</th>
          </tr>`}
    </thead>
    <tbody>
      ${tableRowsHtml || '<tr><td colspan="3" class="center muted">Không có dữ liệu chỉ tiêu trong file XML.</td></tr>'}
    </tbody>
  </table>

  ${appendicesHtml}

  <div class="footer-sign">
    <div class="sign-left">
      Tôi cam đoan số liệu khai trên là đúng và chịu trách nhiệm trước pháp luật về những số liệu đã khai.<br/>
      <span class="muted">File gốc: ${escapeHtml(parsed.fileName)} · Xuất xem PDF từ TaskFlow (thay thế iTaxViewer)</span>
    </div>
    <div class="sign-right">
      <div style="font-style:italic;">Ngày lập: ${escapeHtml(parsed.preparedDate || new Date().toLocaleDateString('vi-VN'))}</div>
      <div class="bold" style="margin-top:3px;">NGƯỜI NỘP THUẾ HOẶC<br/>ĐẠI DIỆN HỢP PHÁP</div>
      ${parsed.signature
        ? `<div class="sig-badge">
            <div class="sig-title">✓ Signature Valid (Chữ ký số điện tử)</div>
            <div>Ký bởi: <strong>${escapeHtml(parsed.signature.signedBy)}</strong></div>
            ${parsed.signature.signedAt ? `<div>Ngày ký: ${escapeHtml(parsed.signature.signedAt)}</div>` : ''}
          </div>`
        : '<div class="muted" style="margin-top:18px;">(Tờ khai chưa gắn chữ ký số trong file XML)</div>'}
    </div>
  </div>
</body>
</html>`;
}

export function printTaxDeclarationPdf(parsed: ParsedTaxXml): void {
  const html = buildTaxDeclarationHtml(parsed);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  if (!win) {
    document.body.removeChild(iframe);
    return;
  }

  win.document.open();
  win.document.write(html);
  win.document.close();

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 800);
  };

  win.onafterprint = cleanup;
  window.setTimeout(() => {
    win.focus();
    win.print();
    cleanup();
  }, 250);
}
