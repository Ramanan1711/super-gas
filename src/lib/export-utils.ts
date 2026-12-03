function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Opens a clean, printable voucher window (for PDF saving / printing).
 * Returns false if the browser blocked the popup.
 */
export function printVoucherHtml(params: {
  title: string;
  agencyName?: string;
  subtitle?: string;
  badge?: string;
  rows: Array<{ label: string; value: string }>;
  footerNote?: string;
}): boolean {
  const win = window.open('', '_blank', 'width=720,height=840');
  if (!win) return false;

  const rowsHtml = params.rows
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;width:38%;">${escapeHtml(r.label)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:700;">${escapeHtml(r.value)}</td>
      </tr>`
    )
    .join('');

  win.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(params.title)}</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#0f172a;max-width:680px;margin:0 auto;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #bc0118;padding-bottom:16px;margin-bottom:20px;">
      <div>
        <div style="font-size:12px;font-weight:800;color:#bc0118;letter-spacing:1px;text-transform:uppercase;">${escapeHtml(params.agencyName || 'Super Gas Logistics')}</div>
        <h1 style="margin:4px 0 0;font-size:22px;font-weight:900;">${escapeHtml(params.title)}</h1>
        ${params.subtitle ? `<p style="margin:4px 0 0;font-size:13px;color:#64748b;">${escapeHtml(params.subtitle)}</p>` : ''}
      </div>
      ${params.badge ? `<span style="background:#f1f5f9;border:1px solid #cbd5e1;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;">${escapeHtml(params.badge)}</span>` : ''}
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      ${rowsHtml}
    </table>
    <p style="margin-top:24px;font-size:11px;color:#64748b;">
      ${escapeHtml(params.footerNote || `Generated on ${new Date().toLocaleString('en-IN')}`)}
    </p>
    <script>window.onload = function(){ window.print(); };</script>
  </body>
</html>`);
  win.document.close();
  return true;
}

/**
 * Triggers a client-side CSV file download.
 */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];

  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
