import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

const STATUS_MAP: Record<string, string> = {
  'PICKUP SCHEDULED': 'READY_FOR_PICKUP',
  'IN TRANSIT': 'IN_TRANSIT',
  'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  UNDELIVERED: 'NDR',
  'RTO INITIATED': 'RTO_IN_TRANSIT',
  'RTO DELIVERED': 'RTO_DELIVERED',
  CANCELED: 'CANCELLED',
};

export async function POST(request: Request) {
  const env = getEnv();
  if (!env.SHIPROCKET_WEBHOOK_TOKEN) {
    return NextResponse.json({ error: 'Shiprocket webhook token not configured' }, { status: 503 });
  }

  const provided = request.headers.get('x-api-key') ?? '';
  const a = Buffer.from(provided);
  const b = Buffer.from(env.SHIPROCKET_WEBHOOK_TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rawBody = await request.text();
  let payload: {
    awb?: string;
    current_status?: string;
    current_timestamp?: string;
    location?: string;
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (!payload.awb || !payload.current_status) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const eventId = crypto.createHash('sha256').update(rawBody).digest('hex');
  const mappedStatus = STATUS_MAP[payload.current_status.toUpperCase()] ?? 'IN_TRANSIT';
  const db = getDb();

  // Deduplication and shipment state mutation happen atomically in one transaction
  const outcome = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(schema.webhookEvents)
      .values({
        provider: 'shiprocket',
        eventId,
        eventType: payload.current_status!,
        payloadJson: payload as Record<string, unknown>,
      })
      .onConflictDoNothing({ target: [schema.webhookEvents.provider, schema.webhookEvents.eventId] })
      .returning({ id: schema.webhookEvents.id });

    if (inserted.length === 0) {
      return { deduplicated: true };
    }

    await tx.execute(
      sql`SELECT id FROM public.shipments WHERE awb_code = ${payload.awb!} FOR UPDATE`,
    );
    const [shipment] = await tx
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.awbCode, payload.awb!))
      .limit(1);
    if (!shipment) return { ignored: 'unknown_awb' };

    await tx.insert(schema.shipmentEvents).values({
      shipmentId: shipment.id,
      status: mappedStatus,
      location: payload.location ?? null,
      rawPayload: payload as Record<string, unknown>,
      occurredAt: payload.current_timestamp ? new Date(payload.current_timestamp) : new Date(),
    });

    await tx
      .update(schema.shipments)
      .set({ status: mappedStatus })
      .where(eq(schema.shipments.id, shipment.id));

    if (shipment.vendorOrderId) {
      if (mappedStatus === 'DELIVERED') {
        const now = new Date();
        // Domestic settlement becomes eligible 48 hours post-delivery
        const eligibleAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
        await tx
          .update(schema.vendorOrders)
          .set({
            fulfillmentStatus: 'DELIVERED',
            deliveredAt: now,
            settlementEligibleAt: shipment.isInternational ? undefined : eligibleAt,
          })
          .where(eq(schema.vendorOrders.id, shipment.vendorOrderId));

        await tx.insert(schema.domainOutboxEvents).values({
          eventName: 'shipment/delivered',
          aggregateType: 'ORDER',
          aggregateId: shipment.orderId,
          payloadJson: { order_id: shipment.orderId, awb: payload.awb },
        });
      } else if (mappedStatus === 'RTO_DELIVERED') {
        // NEVER auto-restock RTO food packages (AGENTS.md Invariant #5)
        await tx
          .update(schema.vendorOrders)
          .set({ fulfillmentStatus: 'RTO' })
          .where(eq(schema.vendorOrders.id, shipment.vendorOrderId));
      } else if (mappedStatus === 'IN_TRANSIT') {
        await tx
          .update(schema.vendorOrders)
          .set({ fulfillmentStatus: 'SHIPPED' })
          .where(eq(schema.vendorOrders.id, shipment.vendorOrderId));
      }
    }

    return { ok: true };
  });

  return NextResponse.json({ ok: true, ...outcome });
}
