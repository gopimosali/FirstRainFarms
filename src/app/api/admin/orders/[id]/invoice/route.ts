import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { renderStatutoryInvoiceHtml } from '@/lib/invoices/generator';

export const dynamic = 'force-dynamic';

/**
 * Renders the immutable statutory GST Tax Invoice or Zero-Rated LUT Export Invoice HTML
 * strictly from historical `invoices_and_credit_notes` + `order_items` snapshots.
 * Ready for browser Print / Save as PDF.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('orders:read');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
  }

  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, id))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  const [invoice] = await db
    .select()
    .from(schema.invoicesAndCreditNotes)
    .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
    .orderBy(desc(schema.invoicesAndCreditNotes.issuedAt))
    .limit(1);

  if (!invoice) {
    return NextResponse.json(
      { error: 'Invoice not issued yet. Confirm payment first.' },
      { status: 404 },
    );
  }

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  const addr = (order.shippingAddressJson ?? {}) as Record<string, string | undefined>;
  const customerAddress = [
    addr.line1,
    addr.line2,
    addr.city,
    addr.state,
    addr.pincode,
    addr.country_code,
  ]
    .filter(Boolean)
    .join(', ');

  const rawHtml = renderStatutoryInvoiceHtml({
    documentType: invoice.documentType as 'TAX_INVOICE' | 'EXPORT_INVOICE' | 'CREDIT_NOTE',
    documentNumber: invoice.documentNumber,
    issuedAtIso: invoice.issuedAt.toISOString(),
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    customerAddress,
    destinationCountryCode: invoice.destinationCountryCode,
    placeOfSupplyState: invoice.placeOfSupplyState,
    placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
    iecCode: invoice.iecCode,
    lutNumber: invoice.lutNumber,
    items: items.map((item) => ({
      title: item.productTitleSnapshot,
      variant: item.variantLabelSnapshot,
      sku: item.skuSnapshot,
      batchCode: item.batchCodeSnapshot,
      hsnCode: item.hsnCode,
      quantity: item.quantity,
      taxableValuePaise: item.taxableValuePaise,
      gstRateBps: item.gstRateBps,
      cgstPaise: item.cgstPaise,
      sgstPaise: item.sgstPaise,
      igstPaise: item.igstPaise,
      lineTotalPaise: item.lineTotalPaise,
    })),
    taxableTotalPaise: invoice.taxableTotalPaise,
    cgstTotalPaise: invoice.cgstTotalPaise,
    sgstTotalPaise: invoice.sgstTotalPaise,
    igstTotalPaise: invoice.igstTotalPaise,
    grandTotalPaise: invoice.grandTotalPaise,
  });

  // Inject print-only CSS + clean top print bar so the founder can Print or Save PDF in 1 click
  const printBar = `
<style>@media print { .frf-no-print { display: none !important; } body { margin: 12px !important; } }</style>
<div class="frf-no-print" style="margin-bottom:20px;padding:10px 14px;background:#F4EEE1;border:1px solid #d7d2c6;border-radius:10px;display:flex;justify-content:space-between;align-items:center;font-size:13px;">
  <span><strong>Statutory Invoice Preview</strong> — Press <strong>Ctrl+P / Cmd+P</strong> to print or save as PDF.</span>
  <button type="button" onclick="window.print()" style="background:#1E3F32;color:#F4EEE1;border:none;border-radius:999px;padding:8px 16px;font-weight:600;cursor:pointer;">Print / Save PDF</button>
</div>
`;

  const html = rawHtml.replace('<body>', `<body>${printBar}`);

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
