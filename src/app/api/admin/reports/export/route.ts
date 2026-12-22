import { desc, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: Request) {
  try {
    await requirePermission('reports:view');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get('type') === 'gst' ? 'gst' : 'orders';
  const db = getDb();

  if (type === 'gst') {
    const rows = await db
      .select({
        hsnCode: schema.orderItems.hsnCode,
        gstRateBps: schema.orderItems.gstRateBps,
        units: sql<number>`COALESCE(SUM(${schema.orderItems.quantity}), 0)::int`,
        taxablePaise: sql<number>`COALESCE(SUM(${schema.orderItems.taxableValuePaise}), 0)::bigint`,
        cgstPaise: sql<number>`COALESCE(SUM(${schema.orderItems.cgstPaise}), 0)::bigint`,
        sgstPaise: sql<number>`COALESCE(SUM(${schema.orderItems.sgstPaise}), 0)::bigint`,
        igstPaise: sql<number>`COALESCE(SUM(${schema.orderItems.igstPaise}), 0)::bigint`,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
      .where(sql`${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED')`)
      .groupBy(schema.orderItems.hsnCode, schema.orderItems.gstRateBps);

    const header = ['HSN Code', 'GST %', 'Units', 'Taxable INR', 'CGST INR', 'SGST INR', 'IGST INR'];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.hsnCode,
          (r.gstRateBps / 100).toFixed(2),
          r.units,
          (Number(r.taxablePaise) / 100).toFixed(2),
          (Number(r.cgstPaise) / 100).toFixed(2),
          (Number(r.sgstPaise) / 100).toFixed(2),
          (Number(r.igstPaise) / 100).toFixed(2),
        ]
          .map(csvCell)
          .join(','),
      ),
    ];

    return new NextResponse(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="first-rain-farms-gst-hsn.csv"',
        'Cache-Control': 'no-store',
      },
    });
  }

  const orders = await db
    .select()
    .from(schema.orders)
    .orderBy(desc(schema.orders.createdAt))
    .limit(1000);

  const header = [
    'Order Number',
    'Created At UTC',
    'Customer Name',
    'Customer Phone',
    'Country',
    'Payment Status',
    'Fulfillment Status',
    'Payment Method',
    'Payment Ref',
    'Subtotal INR',
    'Discount INR',
    'Shipping INR',
    'Tax INR',
    'Grand Total INR',
    'Refunded INR',
  ];

  const lines = [
    header.map(csvCell).join(','),
    ...orders.map((o) =>
      [
        o.orderNumber,
        o.createdAt.toISOString(),
        o.customerName,
        o.customerPhoneE164,
        o.destinationCountryCode,
        o.paymentStatus,
        o.fulfillmentStatus,
        o.paymentMethod ?? '',
        o.razorpayPaymentId ?? '',
        (o.subtotalPaise / 100).toFixed(2),
        (o.discountPaise / 100).toFixed(2),
        ((o.shippingFeePaise + o.shippingTaxPaise) / 100).toFixed(2),
        (o.taxTotalPaise / 100).toFixed(2),
        (o.grandTotalPaise / 100).toFixed(2),
        (o.refundedTotalPaise / 100).toFixed(2),
      ]
        .map(csvCell)
        .join(','),
    ),
  ];

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="first-rain-farms-orders.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
