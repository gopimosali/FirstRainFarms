import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';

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
  CANCELLED: 'CANCELLED',
};

const TERMINAL_FULFILLMENT = new Set(['DELIVERED', 'RTO', 'CANCELLED']);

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
  const mappedStatus = STATUS_MAP[payload.current_status.trim().toUpperCase()] ?? null;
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

    const eventStatusLabel = mappedStatus ?? payload.current_status!.trim().toUpperCase().slice(0, 50);
    await tx.insert(schema.shipmentEvents).values({
      shipmentId: shipment.id,
      status: eventStatusLabel,
      location: payload.location ?? null,
      rawPayload: payload as Record<string, unknown>,
      occurredAt: payload.current_timestamp ? new Date(payload.current_timestamp) : new Date(),
    });

    // Unknown informational Shiprocket statuses are logged as events without mutating order state
    if (!mappedStatus) {
      return { ok: true, unmapped_status: payload.current_status };
    }

    // Lock parent order row before mutating shipment / vendor_orders / parent order
    await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${shipment.orderId} FOR UPDATE`);
    const [parentOrder] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, shipment.orderId))
      .limit(1);

    await tx
      .update(schema.shipments)
      .set({ status: mappedStatus })
      .where(eq(schema.shipments.id, shipment.id));

    if (!parentOrder || parentOrder.fulfillmentStatus === 'CANCELLED') {
      return { ok: true };
    }

    // Target either the specific vendor_order or all vendor_orders in a HUB-consolidated shipment
    const vendorTargetWhere = shipment.vendorOrderId
      ? eq(schema.vendorOrders.id, shipment.vendorOrderId)
      : eq(schema.vendorOrders.orderId, shipment.orderId);

    const existingVendorOrders = await tx
      .select({
        id: schema.vendorOrders.id,
        fulfillmentStatus: schema.vendorOrders.fulfillmentStatus,
      })
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.orderId, shipment.orderId));

    const targetedIds = new Set(
      shipment.vendorOrderId
        ? [shipment.vendorOrderId]
        : existingVendorOrders.map((vo) => vo.id),
    );

    if (mappedStatus === 'DELIVERED') {
      const alreadyDelivered = existingVendorOrders
        .filter((vo) => targetedIds.has(vo.id))
        .every((vo) => vo.fulfillmentStatus === 'DELIVERED');

      if (!alreadyDelivered) {
        const now = new Date();
        // Domestic settlement becomes eligible 48 hours post-delivery
        const eligibleAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
        await tx
          .update(schema.vendorOrders)
          .set({
            fulfillmentStatus: 'DELIVERED',
            deliveredAt: now,
            ...(shipment.isInternational ? {} : { settlementEligibleAt: eligibleAt }),
          })
          .where(vendorTargetWhere);

        const allDelivered = existingVendorOrders.every(
          (vo) => targetedIds.has(vo.id) || vo.fulfillmentStatus === 'DELIVERED',
        );
        await tx
          .update(schema.orders)
          .set({ fulfillmentStatus: allDelivered ? 'DELIVERED' : 'PARTIALLY_SHIPPED' })
          .where(eq(schema.orders.id, shipment.orderId));

        const [ev] = await tx
          .insert(schema.domainOutboxEvents)
          .values({
            eventName: 'shipment/delivered',
            aggregateType: 'ORDER',
            aggregateId: shipment.orderId,
            payloadJson: {
              order_id: shipment.orderId,
              shipment_id: shipment.id,
              awb: payload.awb,
              vendor_order_id: shipment.vendorOrderId ?? null,
              all_delivered: allDelivered,
            },
          })
          .returning({ id: schema.domainOutboxEvents.id });
        return { ok: true, outboxEventId: ev?.id ?? null };
      }
    } else if (mappedStatus === 'RTO_DELIVERED') {
      // NEVER auto-restock RTO food packages (AGENTS.md Invariant #5)
      await tx
        .update(schema.vendorOrders)
        .set({ fulfillmentStatus: 'RTO' })
        .where(vendorTargetWhere);

      const allRto = existingVendorOrders.every(
        (vo) => targetedIds.has(vo.id) || vo.fulfillmentStatus === 'RTO',
      );
      if (allRto) {
        await tx
          .update(schema.orders)
          .set({ fulfillmentStatus: 'RTO' })
          .where(eq(schema.orders.id, shipment.orderId));
      }

      const [ev] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'shipment/exception',
          aggregateType: 'ORDER',
          aggregateId: shipment.orderId,
          payloadJson: {
            order_id: shipment.orderId,
            shipment_id: shipment.id,
            status: mappedStatus,
            awb: payload.awb,
            courier_name: shipment.courierName ?? 'Shiprocket Courier',
            location: payload.location ?? null,
            is_international: shipment.isInternational,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });
      return { ok: true, outboxEventId: ev?.id ?? null };
    } else if (mappedStatus === 'NDR' || mappedStatus === 'RTO_IN_TRANSIT') {
      const [ev] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'shipment/exception',
          aggregateType: 'ORDER',
          aggregateId: shipment.orderId,
          payloadJson: {
            order_id: shipment.orderId,
            shipment_id: shipment.id,
            status: mappedStatus,
            awb: payload.awb,
            courier_name: shipment.courierName ?? 'Shiprocket Courier',
            location: payload.location ?? null,
            is_international: shipment.isInternational,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });
      return { ok: true, outboxEventId: ev?.id ?? null };
    } else if (mappedStatus === 'IN_TRANSIT' || mappedStatus === 'OUT_FOR_DELIVERY') {
      const canAdvance = existingVendorOrders
        .filter((vo) => targetedIds.has(vo.id))
        .some((vo) => !TERMINAL_FULFILLMENT.has(vo.fulfillmentStatus) && vo.fulfillmentStatus !== 'SHIPPED');

      if (canAdvance) {
        await tx
          .update(schema.vendorOrders)
          .set({ fulfillmentStatus: 'SHIPPED' })
          .where(vendorTargetWhere);
      }

      const allShippedOrBeyond = existingVendorOrders.every(
        (vo) =>
          targetedIds.has(vo.id) ||
          vo.fulfillmentStatus === 'SHIPPED' ||
          vo.fulfillmentStatus === 'DELIVERED',
      );

      if (!TERMINAL_FULFILLMENT.has(parentOrder.fulfillmentStatus) && parentOrder.fulfillmentStatus !== 'SHIPPED') {
        await tx
          .update(schema.orders)
          .set({ fulfillmentStatus: allShippedOrBeyond ? 'SHIPPED' : 'PARTIALLY_SHIPPED' })
          .where(eq(schema.orders.id, shipment.orderId));
      }

      if (canAdvance) {
        const [ev] = await tx
          .insert(schema.domainOutboxEvents)
          .values({
            eventName: 'shipment/dispatched',
            aggregateType: 'ORDER',
            aggregateId: shipment.orderId,
            payloadJson: {
              order_id: shipment.orderId,
              shipment_id: shipment.id,
              vendor_order_id: shipment.vendorOrderId ?? null,
              is_partial: Boolean(shipment.vendorOrderId && existingVendorOrders.length > 1),
              dispatch_type: 'SHIPROCKET',
              courier_name: shipment.courierName ?? 'Shiprocket Courier',
              awb_code: payload.awb,
              tracking_url: shipment.trackingUrl ?? null,
            },
          })
          .returning({ id: schema.domainOutboxEvents.id });
        return { ok: true, outboxEventId: ev?.id ?? null };
      }
    }

    return { ok: true };
  });

  if ('outboxEventId' in outcome && outcome.outboxEventId) {
    scheduleOutboxFlush([outcome.outboxEventId]);
  }

  return NextResponse.json({ ok: true, ...outcome });
}
