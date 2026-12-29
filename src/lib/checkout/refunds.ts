import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { nextStatutoryDocumentNumber } from '@/lib/checkout/engine';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import { type ActionResult, executeGuardedMutation } from '@/lib/server/action-wrapper';
import { calculateRefundWaterfall } from '@/lib/tax/gst';

export const issueRefundSchema = z.object({
  idempotency_key: z.string().trim().min(8).max(80),
  order_id: z.string().uuid(),
  claim_id: z.string().uuid().optional().nullable(),
  requested_refund_paise: z.number().int().positive(),
  reason: z.string().trim().min(4).max(200),
});

const REFUNDABLE_PAYMENT_STATUSES = new Set([
  'PAID',
  'PARTIALLY_REFUNDED',
  'PAID_REFUND_REQUIRED',
]);

async function callRazorpayRefundOutsideTx(input: {
  razorpayPaymentId: string;
  amountPaise: number;
  notes: Record<string, string>;
}): Promise<string> {
  const env = getEnv();
  if (!env.NEXT_PUBLIC_RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }
  const auth = Buffer.from(
    `${env.NEXT_PUBLIC_RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`,
  ).toString('base64');

  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.razorpayPaymentId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        speed: 'normal',
        notes: input.notes,
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!res.ok) {
    throw new Error(`RAZORPAY_REFUND_HTTP_${res.status}`);
  }
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error('RAZORPAY_REFUND_MISSING_ID');
  return json.id;
}

export interface IssuedRefundResult {
  refund_id: string;
  status: string;
  razorpay_amount_paise: number;
  wallet_amount_paise: number;
  razorpay_refund_id: string | null;
  credit_note_number: string | null;
  already_existed: boolean;
}

/**
 * Recoverable 3-phase refund state machine:
 * - Phase 1 (tx): Lock order, verify PAID/captured state, compute waterfall, record INITIATED refund ONLY.
 *   (No premature order total update, wallet credit, or statutory Credit Note!)
 * - Phase 2 (outside tx): Call Razorpay Refund API if razorpay_amount_paise > 0.
 *   On failure, mark ONLY the refund row FAILED so order/wallet/credit-note remain untouched.
 * - Phase 3 (tx): Finalize refund -> issue gap-free GST Credit Note, credit wallet portion,
 *   update orders.refunded_total_paise + payment_status, write audit_logs + outbox.
 */
export async function issueOrderRefund(rawInput: unknown): Promise<ActionResult<IssuedRefundResult>> {
  // PHASE 1: Guarded initiation inside PostgreSQL transaction
  const phase1 = await executeGuardedMutation({
    permission: 'orders:refund',
    schema: issueRefundSchema,
    rawInput,
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select()
        .from(schema.refunds)
        .where(eq(schema.refunds.idempotencyKey, input.idempotency_key))
        .limit(1);

      if (existing) {
        return {
          data: {
            refund_id: existing.id,
            status: existing.status,
            order_id: existing.orderId,
            razorpay_amount_paise: existing.razorpayAmountPaise,
            wallet_amount_paise: existing.walletAmountPaise,
            razorpay_payment_id: null as string | null,
            is_manual_order: false,
            razorpay_refund_id: existing.razorpayRefundId,
            requested_refund_paise: existing.razorpayAmountPaise + existing.walletAmountPaise,
            reason: existing.reason,
            actor_user_id: session.user.id,
            already_existed: true,
          },
        };
      }

      // Lock order row FOR UPDATE to prevent double-refund races
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${input.order_id} FOR UPDATE`);
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, input.order_id))
        .limit(1);
      if (!order) throw new Error('ORDER_NOT_FOUND');

      if (!REFUNDABLE_PAYMENT_STATUSES.has(order.paymentStatus)) {
        throw new Error(`ORDER_NOT_REFUNDABLE_IN_STATUS:${order.paymentStatus}`);
      }

      const priorRefunds = await tx
        .select()
        .from(schema.refunds)
        .where(eq(schema.refunds.orderId, order.id));

      // Count both INITIATED and PROCESSED refunds so concurrent refunds cannot exceed captured total
      const activeRefunds = priorRefunds.filter((r) => r.status !== 'FAILED');
      const alreadyRzp = activeRefunds.reduce((s, r) => s + r.razorpayAmountPaise, 0);
      const alreadyWallet = activeRefunds.reduce((s, r) => s + r.walletAmountPaise, 0);

      const waterfall = calculateRefundWaterfall({
        requestedRefundPaise: input.requested_refund_paise,
        capturedRazorpayPaise: order.amountDuePaise,
        alreadyRefundedRazorpayPaise: alreadyRzp,
        walletUsedPaise: order.walletUsedPaise,
        alreadyRefundedWalletPaise: alreadyWallet,
      });

      const isManualOrder =
        Boolean(order.razorpayPaymentId?.startsWith('MANUAL:')) ||
        order.paymentMethod === 'MANUAL_UPI' ||
        order.paymentMethod === 'MANUAL_BANK';

      if (!isManualOrder && waterfall.razorpayRefundPaise > 0 && !order.razorpayPaymentId) {
        throw new Error('MISSING_RAZORPAY_PAYMENT_ID');
      }

      const [refundRow] = await tx
        .insert(schema.refunds)
        .values({
          idempotencyKey: input.idempotency_key,
          orderId: order.id,
          claimId: input.claim_id ?? null,
          creditNoteId: null,
          razorpayAmountPaise: waterfall.razorpayRefundPaise,
          walletAmountPaise: waterfall.walletRefundPaise,
          status: 'INITIATED',
          reason: input.reason,
          createdBy: session.user.id,
          processedAt: null,
        })
        .returning();

      return {
        data: {
          refund_id: refundRow!.id,
          status: 'INITIATED',
          order_id: order.id,
          razorpay_amount_paise: waterfall.razorpayRefundPaise,
          wallet_amount_paise: waterfall.walletRefundPaise,
          razorpay_payment_id: order.razorpayPaymentId,
          is_manual_order: isManualOrder,
          razorpay_refund_id: null as string | null,
          requested_refund_paise: input.requested_refund_paise,
          reason: input.reason,
          actor_user_id: session.user.id,
          already_existed: false,
        },
        audit: {
          action: 'ORDER_REFUND_INITIATED',
          entityType: 'ORDER',
          entityId: order.id,
          after: {
            refund_id: refundRow!.id,
            razorpay_amount_paise: waterfall.razorpayRefundPaise,
            wallet_amount_paise: waterfall.walletRefundPaise,
            reason: input.reason,
          },
        },
      };
    },
  });

  if (!phase1.ok) return phase1;

  if (phase1.data.already_existed) {
    return {
      ok: true,
      data: {
        refund_id: phase1.data.refund_id,
        status: phase1.data.status,
        razorpay_amount_paise: phase1.data.razorpay_amount_paise,
        wallet_amount_paise: phase1.data.wallet_amount_paise,
        razorpay_refund_id: phase1.data.razorpay_refund_id,
        credit_note_number: null,
        already_existed: true,
      },
    };
  }

  const db = getDb();

  // PHASE 2: Call Razorpay Refund API strictly OUTSIDE the database transaction
  // Manual UPI orders record an internal manual refund reference without calling Razorpay HTTP API
  let razorpayRefundId: string | null = null;
  if (phase1.data.razorpay_amount_paise > 0) {
    if (phase1.data.is_manual_order) {
      razorpayRefundId = `MANUAL_REFUND:${phase1.data.refund_id.slice(0, 8).toUpperCase()}`;
    } else {
      try {
        razorpayRefundId = await callRazorpayRefundOutsideTx({
          razorpayPaymentId: phase1.data.razorpay_payment_id!,
          amountPaise: phase1.data.razorpay_amount_paise,
          notes: { refund_id: phase1.data.refund_id, order_id: phase1.data.order_id },
        });
      } catch (err) {
        // Safe rollback: only mark the INITIATED refund row FAILED; order/wallet/credit-note were never mutated
        await db
          .update(schema.refunds)
          .set({ status: 'FAILED' })
          .where(eq(schema.refunds.id, phase1.data.refund_id));

        return {
          ok: false,
          code: 'RAZORPAY_REFUND_FAILED',
          error: err instanceof Error ? err.message : 'Razorpay refund API call failed',
        };
      }
    }
  }

  // PHASE 3: Finalize statutory Credit Note, wallet refund, and order totals atomically
  const finalized = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${phase1.data.order_id} FOR UPDATE`);
    await tx.execute(sql`SELECT id FROM public.refunds WHERE id = ${phase1.data.refund_id} FOR UPDATE`);

    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, phase1.data.order_id))
      .limit(1);
    const [refundRow] = await tx
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.id, phase1.data.refund_id))
      .limit(1);

    if (!order || !refundRow || refundRow.status !== 'INITIATED') {
      throw new Error('REFUND_FINALIZE_STATE_CONFLICT');
    }

    const { fiscalYear, documentNumber } = await nextStatutoryDocumentNumber(tx, 'CREDIT_NOTE');
    const [origInvoice] = await tx
      .select()
      .from(schema.invoicesAndCreditNotes)
      .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
      .limit(1);

    const [creditNote] = await tx
      .insert(schema.invoicesAndCreditNotes)
      .values({
        documentType: 'CREDIT_NOTE',
        documentNumber,
        fiscalYear,
        orderId: order.id,
        originalInvoiceId: origInvoice?.id ?? null,
        destinationCountryCode: order.destinationCountryCode,
        placeOfSupplyState: origInvoice?.placeOfSupplyState ?? order.destinationCountryCode,
        placeOfSupplyStateCode: origInvoice?.placeOfSupplyStateCode ?? null,
        originState: origInvoice?.originState ?? 'Andhra Pradesh',
        originStateCode: origInvoice?.originStateCode ?? '37',
        taxableTotalPaise: phase1.data.requested_refund_paise,
        cgstTotalPaise: 0,
        sgstTotalPaise: 0,
        igstTotalPaise: 0,
        grandTotalPaise: phase1.data.requested_refund_paise,
        pdfR2Key: `credit_notes/${fiscalYear}/${documentNumber.replace(/\//g, '-')}.pdf`,
      })
      .returning();

    await tx
      .update(schema.refunds)
      .set({
        status: 'PROCESSED',
        razorpayRefundId,
        creditNoteId: creditNote?.id ?? null,
        processedAt: new Date(),
      })
      .where(eq(schema.refunds.id, refundRow.id));

    if (phase1.data.wallet_amount_paise > 0 && order.userId) {
      await tx.insert(schema.customerWalletEntries).values({
        userId: order.userId,
        entryType: 'CLAIM_CREDIT',
        amountPaise: phase1.data.wallet_amount_paise,
        referenceType: 'REFUND',
        referenceId: refundRow.id,
        createdBy: phase1.data.actor_user_id,
      });
    }

    const nextRefundedTotal = order.refundedTotalPaise + phase1.data.requested_refund_paise;
    const nextPayStatus =
      nextRefundedTotal >= order.grandTotalPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    const preDispatchStates = new Set([
      'UNFULFILLED',
      'BATCHED_FOR_EXPORT',
      'PACKING',
      'READY_TO_SHIP',
    ]);
    const shouldCancelUnshipped =
      nextPayStatus === 'REFUNDED' && preDispatchStates.has(order.fulfillmentStatus);

    await tx
      .update(schema.orders)
      .set({
        refundedTotalPaise: nextRefundedTotal,
        paymentStatus: nextPayStatus,
        ...(shouldCancelUnshipped ? { fulfillmentStatus: 'CANCELLED' } : {}),
      })
      .where(eq(schema.orders.id, order.id));

    await tx
      .update(schema.vendorOrders)
      .set({
        paymentStatus: nextPayStatus,
        ...(shouldCancelUnshipped ? { fulfillmentStatus: 'CANCELLED' } : {}),
      })
      .where(eq(schema.vendorOrders.orderId, order.id));

    if (nextPayStatus === 'REFUNDED') {
      const unharvestedItems = await tx
        .select({
          variantId: schema.orderItems.variantId,
          windowId: schema.orderItems.madeToOrderWindowId,
        })
        .from(schema.orderItems)
        .where(
          and(
            eq(schema.orderItems.orderId, order.id),
            eq(schema.orderItems.isMadeToOrder, true),
            isNull(schema.orderItems.batchId),
          ),
        );
      const unharvestedVariantIds = [...new Set(unharvestedItems.map((item) => item.variantId))];
      if (unharvestedVariantIds.length > 0) {
        const reservations = await tx
          .select()
          .from(schema.madeToOrderReservations)
          .where(
            and(
              eq(schema.madeToOrderReservations.orderId, order.id),
              inArray(schema.madeToOrderReservations.variantId, unharvestedVariantIds),
              eq(schema.madeToOrderReservations.status, 'COMMITTED'),
            ),
          );
        for (const reservation of reservations) {
          if (!unharvestedItems.some((item) => item.windowId === reservation.windowId)) continue;
          const [cancelled] = await tx
            .update(schema.madeToOrderReservations)
            .set({ status: 'CANCELLED' })
            .where(
              and(
                eq(schema.madeToOrderReservations.id, reservation.id),
                eq(schema.madeToOrderReservations.status, 'COMMITTED'),
              ),
            )
            .returning({ id: schema.madeToOrderReservations.id });
          if (!cancelled) continue;

          const released = await tx
            .update(schema.madeToOrderWindows)
            .set({
              committed: sql`${schema.madeToOrderWindows.committed} - ${reservation.quantity}`,
            })
            .where(
              and(
                eq(schema.madeToOrderWindows.id, reservation.windowId),
                sql`${schema.madeToOrderWindows.committed} >= ${reservation.quantity}`,
              ),
            )
            .returning({ id: schema.madeToOrderWindows.id });
          if (released.length === 0) throw new Error('MTO_CAPACITY_RELEASE_FAILED');
        }
      }
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: phase1.data.actor_user_id,
      action: 'ORDER_REFUND_COMPLETED',
      entityType: 'ORDER',
      entityId: order.id,
      afterJson: {
        refund_id: refundRow.id,
        credit_note: documentNumber,
        razorpay_refund_id: razorpayRefundId,
        razorpay_amount_paise: phase1.data.razorpay_amount_paise,
        wallet_amount_paise: phase1.data.wallet_amount_paise,
      },
    });

    const [outboxEvent] = await tx
      .insert(schema.domainOutboxEvents)
      .values({
        eventName: 'order/refund_completed',
        aggregateType: 'ORDER',
        aggregateId: order.id,
        payloadJson: {
          order_id: order.id,
          order_number: order.orderNumber,
          refund_id: refundRow.id,
          credit_note: documentNumber,
          total_refund_paise: phase1.data.requested_refund_paise,
        },
      })
      .returning({ id: schema.domainOutboxEvents.id });

    return {
      refund_id: refundRow.id,
      status: 'PROCESSED',
      razorpay_amount_paise: phase1.data.razorpay_amount_paise,
      wallet_amount_paise: phase1.data.wallet_amount_paise,
      razorpay_refund_id: razorpayRefundId,
      credit_note_number: documentNumber,
      already_existed: false,
      outbox_event_id: outboxEvent?.id ?? null,
    };
  });

  if (finalized.outbox_event_id) {
    scheduleOutboxFlush([finalized.outbox_event_id]);
  }

  return { ok: true, data: finalized };
}
