import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  commitHeldMtoReservations,
  commitLateMtoCapacity,
  findLateMtoCapacityPlan,
} from '@/lib/checkout/made-to-order';
import { nextStatutoryDocumentNumber } from '@/lib/checkout/engine';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { calculateInvoiceTaxTotals, resolveGstStateCode } from '@/lib/tax/gst';

type DbTransaction = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

export interface RazorpayPaymentEntity {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  method: string | null;
  status: string;
  captured?: boolean;
}

export interface FinalizeRazorpayCaptureOutcome {
  ok: boolean;
  alreadyPaid?: boolean;
  orderNotFound?: boolean;
  paymentStatus?: string;
  outboxEventId?: string | null;
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Verifies the official Razorpay Checkout HMAC-SHA256 signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpayCheckoutSignature(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  keySecret: string;
}): boolean {
  if (
    !input.razorpayOrderId ||
    !input.razorpayPaymentId ||
    !input.razorpaySignature ||
    !input.keySecret
  ) {
    return false;
  }
  const body = `${input.razorpayOrderId}|${input.razorpayPaymentId}`;
  const expected = crypto.createHmac('sha256', input.keySecret).update(body).digest('hex');
  const a = Buffer.from(input.razorpaySignature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function getRazorpayBasicAuthHeader(): string {
  const env = getEnv();
  if (!env.NEXT_PUBLIC_RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }
  return `Basic ${Buffer.from(`${env.NEXT_PUBLIC_RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;
}

/**
 * Fetches a single payment directly from Razorpay's authoritative server API.
 * Always call OUTSIDE any PostgreSQL transaction (AGENTS.md Invariant #6).
 */
export async function fetchRazorpayPaymentFromApi(
  razorpayPaymentId: string,
): Promise<RazorpayPaymentEntity | null> {
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`,
    {
      method: 'GET',
      headers: { Authorization: getRazorpayBasicAuthHeader() },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    },
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => 'unknown');
    throw new Error(`RAZORPAY_PAYMENT_FETCH_FAILED:${res.status}:${errText.slice(0, 120)}`);
  }
  const json = (await res.json()) as Partial<RazorpayPaymentEntity>;
  if (!json.id || typeof json.amount !== 'number' || typeof json.status !== 'string') {
    throw new Error('RAZORPAY_PAYMENT_MALFORMED');
  }
  return {
    id: json.id,
    order_id: typeof json.order_id === 'string' ? json.order_id : null,
    amount: json.amount,
    currency: typeof json.currency === 'string' ? json.currency : 'INR',
    method: typeof json.method === 'string' ? json.method : null,
    status: json.status,
    captured: Boolean(json.captured),
  };
}

/**
 * Fetches all payments associated with a Razorpay order from Razorpay's server API.
 * Always call OUTSIDE any PostgreSQL transaction.
 */
export async function fetchRazorpayOrderPaymentsFromApi(
  razorpayOrderId: string,
): Promise<RazorpayPaymentEntity[]> {
  const res = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}/payments`,
    {
      method: 'GET',
      headers: { Authorization: getRazorpayBasicAuthHeader() },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    },
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    const errText = await res.text().catch(() => 'unknown');
    throw new Error(`RAZORPAY_ORDER_PAYMENTS_FETCH_FAILED:${res.status}:${errText.slice(0, 120)}`);
  }
  const json = (await res.json()) as { items?: Array<Partial<RazorpayPaymentEntity>> };
  if (!Array.isArray(json.items)) return [];
  return json.items
    .filter(
      (item): item is Partial<RazorpayPaymentEntity> & { id: string; amount: number; status: string } =>
        typeof item.id === 'string' &&
        typeof item.amount === 'number' &&
        typeof item.status === 'string',
    )
    .map((item) => ({
      id: item.id,
      order_id: typeof item.order_id === 'string' ? item.order_id : null,
      amount: item.amount,
      currency: typeof item.currency === 'string' ? item.currency : 'INR',
      method: typeof item.method === 'string' ? item.method : null,
      status: item.status,
      captured: Boolean(item.captured),
    }));
}

/**
 * Selects the authoritative captured payment belonging to a given Razorpay order.
 */
export function findCapturedPaymentForOrder(
  payments: RazorpayPaymentEntity[],
  razorpayOrderId: string,
): RazorpayPaymentEntity | null {
  return (
    payments.find(
      (p) =>
        p.order_id === razorpayOrderId &&
        (p.status === 'captured' || p.captured === true) &&
        p.status !== 'failed' &&
        p.status !== 'refunded',
    ) ?? null
  );
}

/**
 * Atomically finalizes a server-verified captured Razorpay payment inside an active PostgreSQL
 * transaction. Shared by:
 *   1. `POST /api/webhooks/razorpay` (async authoritative webhook)
 *   2. `POST /api/checkout/verify-razorpay` (instant <1s post-checkout verification)
 *   3. `GET /api/orders/[id]/status?sync=1` (self-healing status recovery)
 *
 * Uses `SELECT ... FOR UPDATE` on `orders` so concurrent arrivals serialize safely with zero
 * double stock deduction, zero duplicate invoices, and zero duplicate emails.
 */
export async function finalizeCapturedRazorpayPaymentInTx(
  tx: DbTransaction,
  input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    amountPaise: number;
    currency?: string | null;
    paymentMethod?: string | null;
  },
): Promise<FinalizeRazorpayCaptureOutcome> {
  const env = getEnv();

  // Lock target order row FOR UPDATE to serialize concurrent webhooks, instant verify & expiry sweeps
  await tx.execute(
    sql`SELECT id FROM public.orders WHERE razorpay_order_id = ${input.razorpayOrderId} FOR UPDATE`,
  );
  const [order] = await tx
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.razorpayOrderId, input.razorpayOrderId))
    .limit(1);

  if (!order) return { ok: true, orderNotFound: true };
  if (order.paymentStatus === 'PAID' || order.paymentStatus === 'PARTIALLY_REFUNDED' || order.paymentStatus === 'REFUNDED') {
    return { ok: true, alreadyPaid: true, paymentStatus: order.paymentStatus };
  }

  // Mandatory exact amount & currency assertion (AGENTS.md Invariant #6)
  if (
    input.amountPaise !== order.amountDuePaise ||
    (input.currency ?? 'INR').toUpperCase() !== order.presentmentCurrency.toUpperCase()
  ) {
    await tx
      .update(schema.orders)
      .set({
        paymentStatus: 'PAID_REFUND_REQUIRED',
        razorpayPaymentId: input.razorpayPaymentId,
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
          received_paise: input.amountPaise,
          razorpay_payment_id: input.razorpayPaymentId,
        },
      })
      .returning({ id: schema.domainOutboxEvents.id });
    return { ok: true, paymentStatus: 'PAID_REFUND_REQUIRED', outboxEventId: ev?.id ?? null };
  }

  const items = await tx
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  // Handle late payment arriving AFTER the 15-min reservation expiry / failure
  if (order.paymentStatus === 'EXPIRED' || order.paymentStatus === 'FAILED') {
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

    // PHASE A: Lock and verify ALL batches BEFORE mutating ANY batch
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
      await tx
        .update(schema.orders)
        .set({
          paymentStatus: 'PAID_REFUND_REQUIRED',
          razorpayPaymentId: input.razorpayPaymentId,
          paymentMethod: input.paymentMethod ?? null,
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
            razorpay_payment_id: input.razorpayPaymentId,
            reason: !stockAvailable
              ? 'INSUFFICIENT_STOCK'
              : !mtoCapacityAvailable
                ? 'MTO_CAPACITY_UNAVAILABLE'
                : 'INSUFFICIENT_WALLET_BALANCE',
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });
      return { ok: true, paymentStatus: 'PAID_REFUND_REQUIRED', outboxEventId: ev?.id ?? null };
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
        note: `Late Razorpay capture ${input.razorpayPaymentId} recovered atomically`,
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
        note: `Razorpay payment ${input.razorpayPaymentId} captured`,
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
      razorpayPaymentId: input.razorpayPaymentId,
      paymentMethod: input.paymentMethod ?? null,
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

  return { ok: true, paymentStatus: 'PAID', outboxEventId: ev?.id ?? null };
}
