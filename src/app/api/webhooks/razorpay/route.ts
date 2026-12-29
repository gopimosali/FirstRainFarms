import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import {
  commitHeldMtoReservations,
  commitLateMtoCapacity,
  findLateMtoCapacityPlan,
} from '@/lib/checkout/made-to-order';
import { nextStatutoryDocumentNumber } from '@/lib/checkout/engine';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import { calculateInvoiceTaxTotals, resolveGstStateCode } from '@/lib/tax/gst';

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

      // Lock target order row FOR UPDATE to serialize concurrent webhooks & expiry sweeps
      await tx.execute(
        sql`SELECT id FROM public.orders WHERE razorpay_order_id = ${payment.order_id} FOR UPDATE`,
      );
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.razorpayOrderId, payment.order_id))
        .limit(1);

      if (!order || order.paymentStatus === 'PAID') return { ok: true };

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
        const [ev] = await tx
          .insert(schema.domainOutboxEvents)
          .values({
            eventName: 'order/amount_mismatch_alert',
            aggregateType: 'ORDER',
            aggregateId: order.id,
            payloadJson: {
              expected_paise: order.amountDuePaise,
              received_paise: payment.amount,
              razorpay_payment_id: payment.id,
            },
          })
          .returning({ id: schema.domainOutboxEvents.id });
        return { ok: true, outboxEventId: ev?.id ?? null };
      }

      const items = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));

      // Handle late payment arriving AFTER the 15-min reservation expiry / failure
      if (order.paymentStatus === 'EXPIRED' || order.paymentStatus === 'FAILED') {
        // Aggregate quantities per batch & sort deterministically to prevent deadlocks
        const requiredByBatch = new Map<string, number>();
        let stockAvailable = true;
        for (const item of items) {
          if (item.isMadeToOrder) continue;
          if (!item.batchId) {
            stockAvailable = false;
            continue;
          }
          requiredByBatch.set(item.batchId, (requiredByBatch.get(item.batchId) ?? 0) + item.quantity);
        }
        const sortedBatches = Array.from(requiredByBatch.entries()).sort(([a], [b]) =>
          a.localeCompare(b),
        );

        // PHASE A: Lock and verify ALL batches BEFORE mutating ANY batch (prevents partial stock deductions)
        for (const [batchId, requiredQty] of sortedBatches) {
          const rows = await tx.execute(sql`
            SELECT status, on_hand, reserved
            FROM public.product_batches
            WHERE id = ${batchId}
            FOR UPDATE
          `);
          const row = rows.rows[0] as { status: string; on_hand: number; reserved: number } | undefined;
          if (!row || row.status !== 'ACTIVE' || Number(row.on_hand) - Number(row.reserved) < requiredQty) {
            stockAvailable = false;
            break;
          }
        }

        const lateMtoPlan = await findLateMtoCapacityPlan(tx, order.id);
        const mtoCapacityAvailable = lateMtoPlan !== null;

        // PHASE B: Reconcile restored wallet funding under a user-row lock BEFORE mutating anything
        let walletFundingOk = true;
        if (stockAvailable && order.walletUsedPaise > 0) {
          if (!order.userId) {
            walletFundingOk = false;
          } else {
            await tx.execute(sql`SELECT id FROM public.users WHERE id = ${order.userId} FOR UPDATE`);
            const [bal] = await tx
              .select({
                total: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
              })
              .from(schema.customerWalletEntries)
              .where(eq(schema.customerWalletEntries.userId, order.userId));
            if (Number(bal?.total ?? 0) < order.walletUsedPaise) {
              walletFundingOk = false;
            }
          }
        }

        if (!stockAvailable || !mtoCapacityAvailable || !walletFundingOk) {
          // ZERO stock or wallet mutations occurred; route cleanly to refund-required
          await tx
            .update(schema.orders)
            .set({
              paymentStatus: 'PAID_REFUND_REQUIRED',
              razorpayPaymentId: payment.id,
              paymentMethod: payment.method ?? null,
            })
            .where(eq(schema.orders.id, order.id));
          const [ev] = await tx
            .insert(schema.domainOutboxEvents)
            .values({
              eventName: 'order/late_payment_refund_required',
              aggregateType: 'ORDER',
              aggregateId: order.id,
              payloadJson: {
                order_id: order.id,
                razorpay_payment_id: payment.id,
                reason: !stockAvailable
                  ? 'INSUFFICIENT_STOCK'
                  : !mtoCapacityAvailable
                    ? 'MTO_CAPACITY_UNAVAILABLE'
                    : 'INSUFFICIENT_WALLET_BALANCE',
              },
            })
            .returning({ id: schema.domainOutboxEvents.id });
          return { ok: true, outboxEventId: ev?.id ?? null };
        }

        // PHASE C: Both all-or-nothing stock AND wallet funding verified — apply every deduction atomically
        for (const [batchId, requiredQty] of sortedBatches) {
          await tx
            .update(schema.productBatches)
            .set({ onHand: sql`${schema.productBatches.onHand} - ${requiredQty}` })
            .where(eq(schema.productBatches.id, batchId));

          await tx.insert(schema.inventoryMovements).values({
            batchId,
            deltaOnHand: -requiredQty,
            deltaReserved: 0,
            reasonCode: 'SALE_COMMIT',
            referenceType: 'ORDER_LATE_RECOVERY',
            referenceId: order.id,
            note: `Late Razorpay capture ${payment.id} recovered atomically`,
          });
        }
        await commitLateMtoCapacity(tx, order.id, lateMtoPlan);

        if (order.walletUsedPaise > 0 && order.userId) {
          await tx.insert(schema.customerWalletEntries).values({
            userId: order.userId,
            entryType: 'ORDER_REDEMPTION',
            amountPaise: -order.walletUsedPaise,
            referenceType: 'ORDER_LATE_RECOVERY',
            referenceId: order.id,
          });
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
        await commitHeldMtoReservations(tx, order.id);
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

      // Issue gap-free statutory invoice number only if one does not already exist
      const [existingInvoice] = await tx
        .select({ documentNumber: schema.invoicesAndCreditNotes.documentNumber })
        .from(schema.invoicesAndCreditNotes)
        .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
        .limit(1);

      let documentNumber = existingInvoice?.documentNumber ?? null;
      if (!documentNumber) {
        const docType = order.isExport ? 'EXPORT_INVOICE' : 'TAX_INVOICE';
        const { fiscalYear, documentNumber: issuedNumber } = await nextStatutoryDocumentNumber(
          tx,
          docType,
        );
        documentNumber = issuedNumber;
        const shippingState = String((order.shippingAddressJson as { state?: string })?.state ?? '');
        const totals = calculateInvoiceTaxTotals({
          items,
          shippingFeePaise: order.shippingFeePaise,
          shippingGstRateBps: order.shippingGstRateBps,
          shippingTaxPaise: order.shippingTaxPaise,
          originState: '37',
          destinationState: shippingState,
          isExport: order.isExport,
        });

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
          taxableTotalPaise: totals.taxableTotalPaise,
          cgstTotalPaise: totals.cgstTotalPaise,
          sgstTotalPaise: totals.sgstTotalPaise,
          igstTotalPaise: totals.igstTotalPaise,
          grandTotalPaise: order.grandTotalPaise,
          pdfR2Key: `invoices/${fiscalYear}/${documentNumber.replace(/\//g, '-')}.pdf`,
          commercialInvoiceR2Key: order.isExport
            ? `invoices/${fiscalYear}/${documentNumber.replace(/\//g, '-')}-commercial.pdf`
            : null,
        });
      }

      const [ev] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'order/paid',
          aggregateType: 'ORDER',
          aggregateId: order.id,
          payloadJson: {
            order_id: order.id,
            order_number: order.orderNumber,
            document_number: documentNumber,
            is_export: order.isExport,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });

      return { ok: true, outboxEventId: ev?.id ?? null };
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
