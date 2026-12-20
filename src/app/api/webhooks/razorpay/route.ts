import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { nextStatutoryDocumentNumber } from '@/lib/checkout/engine';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { resolveGstStateCode } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

function verifyRazorpaySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const env = getEnv();
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature');
  if (!verifyRazorpaySignature(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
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

  const eventType = payload.event ?? 'unknown';
  const eventId =
    request.headers.get('x-razorpay-event-id') ??
    crypto.createHash('sha256').update(rawBody).digest('hex');

  const db = getDb();

  // Deduplicate idempotently via webhook_events
  const inserted = await db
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
    return NextResponse.json({ ok: true, deduplicated: true });
  }

  // 1. payment.captured
  if (eventType === 'payment.captured') {
    const payment = payload.payload?.payment?.entity;
    if (!payment?.order_id || !payment.id || typeof payment.amount !== 'number') {
      return NextResponse.json({ ok: true, ignored: 'malformed_payment' });
    }

    await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.razorpayOrderId, payment.order_id!))
        .limit(1);

      if (!order) return;
      if (order.paymentStatus === 'PAID') return;

      // Mandatory exact amount & currency assertion (AGENTS.md Invariant #6)
      if (
        payment.amount !== order.amountDuePaise ||
        (payment.currency ?? 'INR').toUpperCase() !== order.presentmentCurrency.toUpperCase()
      ) {
        await tx
          .update(schema.orders)
          .set({
            paymentStatus: 'PAID_REFUND_REQUIRED',
            razorpayPaymentId: payment.id,
          })
          .where(eq(schema.orders.id, order.id));
        await tx.insert(schema.domainOutboxEvents).values({
          eventName: 'order/amount_mismatch_alert',
          aggregateType: 'ORDER',
          aggregateId: order.id,
          payloadJson: {
            expected_paise: order.amountDuePaise,
            received_paise: payment.amount,
            razorpay_payment_id: payment.id,
          },
        });
        return;
      }

      const items = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));

      // Handle late payment after 15-min reservation expiry
      if (order.paymentStatus === 'EXPIRED' || order.paymentStatus === 'FAILED') {
        const sortedItems = [...items].sort((a, b) => a.batchId.localeCompare(b.batchId));
        let canRecover = true;
        for (const item of sortedItems) {
          const updated = await tx
            .update(schema.productBatches)
            .set({ onHand: sql`${schema.productBatches.onHand} - ${item.quantity}` })
            .where(
              and(
                eq(schema.productBatches.id, item.batchId),
                eq(schema.productBatches.status, 'ACTIVE'),
                sql`(${schema.productBatches.onHand} - ${schema.productBatches.reserved}) >= ${item.quantity}`,
              ),
            )
            .returning({ id: schema.productBatches.id });
          if (updated.length === 0) {
            canRecover = false;
            break;
          }
        }

        if (!canRecover) {
          // Stock is gone: flag for automatic/immediate refund
          await tx
            .update(schema.orders)
            .set({
              paymentStatus: 'PAID_REFUND_REQUIRED',
              razorpayPaymentId: payment.id,
              paymentMethod: payment.method ?? null,
            })
            .where(eq(schema.orders.id, order.id));
          await tx.insert(schema.domainOutboxEvents).values({
            eventName: 'order/late_payment_refund_required',
            aggregateType: 'ORDER',
            aggregateId: order.id,
            payloadJson: { order_id: order.id, razorpay_payment_id: payment.id },
          });
          return;
        }
      } else {
        // Normal path: commit HELD reservations
        const holds = await tx
          .select()
          .from(schema.inventoryReservations)
          .where(
            and(
              eq(schema.inventoryReservations.orderId, order.id),
              eq(schema.inventoryReservations.status, 'HELD'),
            ),
          );

        for (const hold of holds.sort((a, b) => a.batchId.localeCompare(b.batchId))) {
          await tx
            .update(schema.productBatches)
            .set({
              onHand: sql`${schema.productBatches.onHand} - ${hold.quantity}`,
              reserved: sql`GREATEST(0, ${schema.productBatches.reserved} - ${hold.quantity})`,
            })
            .where(eq(schema.productBatches.id, hold.batchId));

          await tx.insert(schema.inventoryMovements).values({
            batchId: hold.batchId,
            deltaOnHand: -hold.quantity,
            deltaReserved: -hold.quantity,
            reasonCode: 'SALE_COMMIT',
            referenceType: 'ORDER',
            referenceId: order.id,
            note: `Razorpay payment ${payment.id} captured`,
          });
        }

        await tx
          .update(schema.inventoryReservations)
          .set({ status: 'COMMITTED' })
          .where(eq(schema.inventoryReservations.orderId, order.id));
      }

      const nextFulfillment = order.isExport ? 'BATCHED_FOR_EXPORT' : 'UNFULFILLED';
      await tx
        .update(schema.orders)
        .set({
          paymentStatus: 'PAID',
          fulfillmentStatus: nextFulfillment,
          razorpayPaymentId: payment.id,
          paymentMethod: payment.method ?? null,
          paidAt: new Date(),
        })
        .where(eq(schema.orders.id, order.id));

      await tx
        .update(schema.vendorOrders)
        .set({
          paymentStatus: 'PAID',
          fulfillmentStatus: nextFulfillment,
        })
        .where(eq(schema.vendorOrders.orderId, order.id));

      // Issue gap-free statutory invoice number
      const docType = order.isExport ? 'EXPORT_INVOICE' : 'TAX_INVOICE';
      const { fiscalYear, documentNumber } = await nextStatutoryDocumentNumber(tx, docType);
      const shippingState = String((order.shippingAddressJson as { state?: string })?.state ?? '');
      const taxableSum = items.reduce((s, i) => s + i.taxableValuePaise, 0);
      const cgstSum = items.reduce((s, i) => s + i.cgstPaise, 0);
      const sgstSum = items.reduce((s, i) => s + i.sgstPaise, 0);
      const igstSum = items.reduce((s, i) => s + i.igstPaise, 0);

      await tx.insert(schema.invoicesAndCreditNotes).values({
        documentType: docType,
        documentNumber,
        fiscalYear,
        orderId: order.id,
        destinationCountryCode: order.destinationCountryCode,
        placeOfSupplyState: shippingState || order.destinationCountryCode,
        placeOfSupplyStateCode: order.isExport ? null : resolveGstStateCode(shippingState),
        originState: 'Andhra Pradesh',
        originStateCode: '37',
        iecCode: order.isExport ? (env.EXPORT_IEC_CODE ?? null) : null,
        lutNumber: order.isExport ? (env.EXPORT_LUT_NUMBER ?? null) : null,
        taxableTotalPaise: taxableSum,
        cgstTotalPaise: cgstSum,
        sgstTotalPaise: sgstSum,
        igstTotalPaise: igstSum,
        grandTotalPaise: order.grandTotalPaise,
        pdfR2Key: `invoices/${fiscalYear}/${documentNumber.replace(/\//g, '-')}.pdf`,
        commercialInvoiceR2Key: order.isExport
          ? `invoices/${fiscalYear}/${documentNumber.replace(/\//g, '-')}-commercial.pdf`
          : null,
      });

      await tx.insert(schema.domainOutboxEvents).values({
        eventName: 'order/paid',
        aggregateType: 'ORDER',
        aggregateId: order.id,
        payloadJson: {
          order_id: order.id,
          order_number: order.orderNumber,
          document_number: documentNumber,
          is_export: order.isExport,
        },
      });
    });

    return NextResponse.json({ ok: true });
  }

  // 2. payment.dispute.created -> freeze unsettled vendor payouts with DISPUTE_HOLD
  if (eventType === 'payment.dispute.created') {
    const dispute = payload.payload?.dispute?.entity;
    if (dispute?.payment_id) {
      await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.razorpayPaymentId, dispute.payment_id!))
          .limit(1);
        if (!order) return;

        await tx
          .update(schema.orders)
          .set({ hasActiveDispute: true })
          .where(eq(schema.orders.id, order.id));

        const vos = await tx
          .select()
          .from(schema.vendorOrders)
          .where(eq(schema.vendorOrders.orderId, order.id));

        for (const vo of vos) {
          await tx.insert(schema.vendorLedgerEntries).values({
            vendorId: vo.vendorId,
            vendorOrderId: vo.id,
            entryType: 'DISPUTE_HOLD',
            amountPaise: -vo.netPayablePaise,
            note: `Chargeback dispute ${dispute.id ?? 'unknown'} opened`,
          });
        }
      });
    }
    return NextResponse.json({ ok: true });
  }

  // 3. refund.processed / refund.failed
  if (eventType === 'refund.processed' || eventType === 'refund.failed') {
    const refund = payload.payload?.refund?.entity;
    if (refund?.id) {
      await db
        .update(schema.refunds)
        .set({
          status: eventType === 'refund.processed' ? 'PROCESSED' : 'FAILED',
          processedAt: eventType === 'refund.processed' ? new Date() : null,
        })
        .where(eq(schema.refunds.razorpayRefundId, refund.id));
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: true });
}
