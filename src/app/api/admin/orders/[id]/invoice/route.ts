import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import {
  buildStatutoryInvoiceDataFromRecords,
  renderStatutoryInvoiceHtml,
} from '@/lib/invoices/generator';
import {
  getPaymentSupportSettings,
  getPlatformComplianceSettings,
} from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

/**
 * Renders the immutable statutory GST Tax Invoice or Zero-Rated LUT Export Invoice HTML
 * strictly from historical `invoices_and_credit_notes` + `orders` + `order_items` snapshots.
 * Ready for browser Print / Save as PDF using the shared Laravel-style layout.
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

  const [invoiceRows, items, platformCompliance, paymentSupport] = await Promise.all([
    db
      .select()
      .from(schema.invoicesAndCreditNotes)
      .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
      .orderBy(desc(schema.invoicesAndCreditNotes.issuedAt))
      .limit(1),
    db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id)),
    getPlatformComplianceSettings(),
    getPaymentSupportSettings(),
  ]);

  const invoice = invoiceRows[0];
  if (!invoice) {
    return NextResponse.json(
      { error: 'Invoice not issued yet. Confirm payment first.' },
      { status: 404 },
    );
  }

  const invoiceData = buildStatutoryInvoiceDataFromRecords({
    order,
    invoice,
    items,
    platformCompliance,
    paymentSupport,
  });

  const html = renderStatutoryInvoiceHtml(invoiceData, { includePrintBar: true });

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
