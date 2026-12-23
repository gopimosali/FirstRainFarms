import { formatInrFromPaise } from '@/lib/tax/gst';

export interface StatutoryInvoiceData {
  documentType: 'TAX_INVOICE' | 'EXPORT_INVOICE' | 'CREDIT_NOTE';
  documentNumber: string;
  issuedAtIso: string;
  orderNumber: string;
  customerName: string;
  customerAddress: string;
  destinationCountryCode: string;
  placeOfSupplyState: string;
  placeOfSupplyStateCode: string | null;
  iecCode: string | null;
  lutNumber: string | null;
  items: Array<{
    title: string;
    variant: string;
    sku: string;
    batchCode: string | null;
    hsnCode: string;
    quantity: number;
    taxableValuePaise: number;
    gstRateBps: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
  }>;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  grandTotalPaise: number;
}

function escHtml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an immutable statutory GST Tax Invoice / Zero-Rated LUT Export Invoice / Credit Note HTML
 * purely from historical order_items snapshots (NEVER joins back to live products prices).
 */
export function renderStatutoryInvoiceHtml(doc: StatutoryInvoiceData): string {
  const titleMap = {
    TAX_INVOICE: 'TAX INVOICE (Original for Recipient)',
    EXPORT_INVOICE: 'ZERO-RATED EXPORT INVOICE (Supply Meant for Export Under LUT Without Payment of IGST)',
    CREDIT_NOTE: 'GST CREDIT NOTE',
  };

  const rowsHtml = doc.items
    .map(
      (item, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escHtml(item.title)}</strong><br/><small>${escHtml(item.variant)}${item.batchCode ? ` · Batch ${escHtml(item.batchCode)}` : ' · Made-to-order; batch recorded before dispatch'}</small></td>
        <td>${escHtml(item.hsnCode)}</td>
        <td style="text-align:right">${item.quantity}</td>
        <td style="text-align:right">${formatInrFromPaise(item.taxableValuePaise)}</td>
        <td style="text-align:right">${(item.gstRateBps / 100).toFixed(0)}%</td>
        <td style="text-align:right">${formatInrFromPaise(item.cgstPaise + item.sgstPaise + item.igstPaise)}</td>
        <td style="text-align:right"><strong>${formatInrFromPaise(item.lineTotalPaise)}</strong></td>
      </tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escHtml(doc.documentNumber)} — First Rain Farms</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; color: #1E3F32; margin: 32px; background: #fff; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #1E3F32; padding-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
  th, td { border: 1px solid #d7d2c6; padding: 8px; text-align: left; }
  th { background: #F4EEE1; }
  .totals { margin-top: 16px; width: 320px; margin-left: auto; font-size: 13px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .grand { border-top: 2px solid #1E3F32; font-weight: 700; font-size: 15px; padding-top: 8px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;font-size:22px;">FIRST RAIN FARMS</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#A65A38;">Life Grows Here, Naturally. · Seller of Record</p>
      <p style="margin:4px 0 0;font-size:12px;">Origin State: Andhra Pradesh (37)${doc.iecCode ? ` · IEC: ${escHtml(doc.iecCode)}` : ''}${doc.lutNumber ? ` · LUT: ${escHtml(doc.lutNumber)}` : ''}</p>
    </div>
    <div style="text-align:right;font-size:12px;">
      <p style="margin:0;font-weight:700;">${escHtml(titleMap[doc.documentType])}</p>
      <p style="margin:4px 0 0;">Doc #: <strong>${escHtml(doc.documentNumber)}</strong></p>
      <p style="margin:2px 0 0;">Order #: ${escHtml(doc.orderNumber)}</p>
      <p style="margin:2px 0 0;">Issued: ${escHtml(doc.issuedAtIso.slice(0, 10))}</p>
    </div>
  </div>
  <div style="margin-top:16px;font-size:13px;">
    <strong>Bill / Ship To:</strong> ${escHtml(doc.customerName)}<br/>
    ${escHtml(doc.customerAddress)}<br/>
    Place of Supply: ${escHtml(doc.placeOfSupplyState)}${doc.placeOfSupplyStateCode ? ` (${escHtml(doc.placeOfSupplyStateCode)})` : ''} · Country: ${escHtml(doc.destinationCountryCode)}
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th><th>Description</th><th>HSN/HS</th><th>Qty</th><th>Taxable</th><th>GST %</th><th>GST Amt</th><th>Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div><span>Taxable Value</span><span>${formatInrFromPaise(doc.taxableTotalPaise)}</span></div>
    <div><span>CGST</span><span>${formatInrFromPaise(doc.cgstTotalPaise)}</span></div>
    <div><span>SGST</span><span>${formatInrFromPaise(doc.sgstTotalPaise)}</span></div>
    <div><span>IGST</span><span>${formatInrFromPaise(doc.igstTotalPaise)}</span></div>
    <div class="grand"><span>Grand Total</span><span>${formatInrFromPaise(doc.grandTotalPaise)}</span></div>
  </div>
</body>
</html>`;
}
