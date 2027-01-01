import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import {
  finalizeCapturedRazorpayPaymentInTx,
  verifyRazorpayWebhookSignature,
} from '@/lib/checkout/razorpay-capture';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const env = getEnv();
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature');
  if (!verifyRazorpayWebhookSignature(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  let payload: {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          method?: string;
        };
      };
      refund?: {
        entity?: {
          id?: string;
          payment_id?: string;
          amount?: number;
          status?: string;
        };
      };
      dispute?: {
        entity?: {
          id?: string;
          payment_id?: string;
          amount?: number;
          status?: string;
        };
      };
    };
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const eventType = payload.event ?? 'unknown';
  const eventId =
    request.headers.get('x-razorpay-event-id') ??
    crypto.createHash('sha256').update(rawBody).digest('hex');

  const db = getDb();

  // Deduplication AND state transitions run inside ONE atomic PostgreSQL transaction.
  // If any write fails, PostgreSQL rolls back webhook_events too so Razorpay's retry succeeds.
  const outcome = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(schema.webhookEvents)
      .values({
        provider: 'razorpay',
        eventId,
        eventType,
        payloadJson: payload as Record<string, unknown>,
      })
      .onConflictDoNothing({ target: [schema.webhookEvents.provider, schema.webhookEvents.eventId] })
      .returning({ id: schema.webhookEvents.id });

    if (inserted.length === 0) {
      return { deduplicated: true };
    }

    // 1. payment.captured
    if (eventType === 'payment.captured') {
      const payment = payload.payload?.payment?.entity;
      if (!payment?.order_id || !payment.id || typeof payment.amount !== 'number') {
        return { ignored: 'malformed_payment' };
      }

      return finalizeCapturedRazorpayPaymentInTx(tx, {
        razorpayOrderId: payment.order_id,
        razorpayPaymentId: payment.id,
        amountPaise: payment.amount,
        currency: payment.currency ?? 'INR',
        paymentMethod: payment.method ?? null,
      });
    }

    // 2. payment.dispute.created / won / lost -> freeze or release vendor payout holds
    if (
      eventType === 'payment.dispute.created' ||
      eventType === 'payment.dispute.won' ||
      eventType === 'payment.dispute.lost'
    ) {
      const dispute = payload.payload?.dispute?.entity;
      if (dispute?.payment_id) {
        await tx.execute(
          sql`SELECT id FROM public.orders WHERE razorpay_payment_id = ${dispute.payment_id} FOR UPDATE`,
        );
        const [order] = await tx
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.razorpayPaymentId, dispute.payment_id))
          .limit(1);
        if (!order) return { ok: true };

        const vos = await tx
          .select()
          .from(schema.vendorOrders)
          .where(eq(schema.vendorOrders.orderId, order.id));

        if (eventType === 'payment.dispute.created') {
          await tx
            .update(schema.orders)
            .set({ hasActiveDispute: true })
            .where(eq(schema.orders.id, order.id));

          for (const vo of vos) {
            const [existingHold] = await tx
              .select({ id: schema.vendorLedgerEntries.id })
              .from(schema.vendorLedgerEntries)
              .where(
                and(
                  eq(schema.vendorLedgerEntries.vendorOrderId, vo.id),
                  eq(schema.vendorLedgerEntries.entryType, 'DISPUTE_HOLD'),
                ),
              )
              .limit(1);
            if (!existingHold) {
              await tx.insert(schema.vendorLedgerEntries).values({
                vendorId: vo.vendorId,
                vendorOrderId: vo.id,
                entryType: 'DISPUTE_HOLD',
                amountPaise: -vo.netPayablePaise,
                note: `Chargeback dispute ${dispute.id ?? 'unknown'} opened`,
              });
            }
          }
        } else if (eventType === 'payment.dispute.won') {
          await tx
            .update(schema.orders)
            .set({ hasActiveDispute: false })
            .where(eq(schema.orders.id, order.id));

          for (const vo of vos) {
            const [existingHold] = await tx
              .select({ amountPaise: schema.vendorLedgerEntries.amountPaise })
              .from(schema.vendorLedgerEntries)
              .where(
                and(
                  eq(schema.vendorLedgerEntries.vendorOrderId, vo.id),
                  eq(schema.vendorLedgerEntries.entryType, 'DISPUTE_HOLD'),
                ),
              )
              .limit(1);
            const [existingRelease] = await tx
              .select({ id: schema.vendorLedgerEntries.id })
              .from(schema.vendorLedgerEntries)
              .where(
                and(
                  eq(schema.vendorLedgerEntries.vendorOrderId, vo.id),
                  eq(schema.vendorLedgerEntries.entryType, 'ADJUSTMENT'),
                  sql`${schema.vendorLedgerEntries.note} LIKE 'DISPUTE_RELEASE:%'`,
                ),
              )
              .limit(1);

            if (existingHold && !existingRelease) {
              await tx.insert(schema.vendorLedgerEntries).values({
                vendorId: vo.vendorId,
                vendorOrderId: vo.id,
                entryType: 'ADJUSTMENT',
                amountPaise: Math.abs(existingHold.amountPaise),
                note: `DISPUTE_RELEASE: Chargeback dispute ${dispute.id ?? 'unknown'} won`,
              });
            }
          }
        } else {
          // payment.dispute.lost: clear active flag while retaining DISPUTE_HOLD clawback
          await tx
            .update(schema.orders)
            .set({ hasActiveDispute: false })
            .where(eq(schema.orders.id, order.id));
        }

        const [ev] = await tx
          .insert(schema.domainOutboxEvents)
          .values({
            eventName: 'order/payment_dispute_alert',
            aggregateType: 'ORDER',
            aggregateId: order.id,
            payloadJson: {
              order_id: order.id,
              order_number: order.orderNumber,
              event_type: eventType,
              dispute_id: dispute.id ?? null,
              razorpay_payment_id: dispute.payment_id,
              amount_paise: dispute.amount ?? order.grandTotalPaise,
            },
          })
          .returning({ id: schema.domainOutboxEvents.id });
        return { ok: true, outboxEventId: ev?.id ?? null };
      }
      return { ok: true };
    }

    // 3. refund.processed / refund.failed
    if (eventType === 'refund.processed' || eventType === 'refund.failed') {
      const refund = payload.payload?.refund?.entity;
      if (refund?.id) {
        await tx.execute(
          sql`SELECT id FROM public.refunds WHERE razorpay_refund_id = ${refund.id} FOR UPDATE`,
        );
        const [row] = await tx
          .select()
          .from(schema.refunds)
          .where(eq(schema.refunds.razorpayRefundId, refund.id))
          .limit(1);

        if (row) {
          if (eventType === 'refund.processed') {
            await tx
              .update(schema.refunds)
              .set({ status: 'PROCESSED', processedAt: row.processedAt ?? new Date() })
              .where(eq(schema.refunds.id, row.id));
          } else {
            await tx
              .update(schema.refunds)
              .set({ status: 'FAILED' })
              .where(eq(schema.refunds.id, row.id));

            // Compensate order refunded_total_paise if this refund had already been finalized
            await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${row.orderId} FOR UPDATE`);
            const [order] = await tx
              .select()
              .from(schema.orders)
              .where(eq(schema.orders.id, row.orderId))
              .limit(1);

            if (order && row.processedAt) {
              const reversedRefundedTotal = Math.max(
                0,
                order.refundedTotalPaise - row.razorpayAmountPaise,
              );
              await tx
                .update(schema.orders)
                .set({
                  refundedTotalPaise: reversedRefundedTotal,
                  paymentStatus: reversedRefundedTotal === 0 ? 'PAID' : 'PARTIALLY_REFUNDED',
                })
                .where(eq(schema.orders.id, order.id));
            }

            const [ev] = await tx
              .insert(schema.domainOutboxEvents)
              .values({
                eventName: 'order/refund_failed_alert',
                aggregateType: 'ORDER',
                aggregateId: row.orderId,
                payloadJson: {
                  refund_id: row.id,
                  razorpay_refund_id: refund.id,
                  razorpay_amount_paise: row.razorpayAmountPaise,
                },
              })
              .returning({ id: schema.domainOutboxEvents.id });
            return { ok: true, outboxEventId: ev?.id ?? null };
          }
        }
      }
      return { ok: true };
    }

    return { ok: true };
  });

  if ('outboxEventId' in outcome && outcome.outboxEventId) {
    scheduleOutboxFlush([outcome.outboxEventId]);
  }

  return NextResponse.json({ ok: true, ...outcome });
}
