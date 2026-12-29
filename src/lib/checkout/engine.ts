import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { findExistingAccountByContact } from '@/lib/account/existing-account';
import { normalizeShippingPhoneE164 } from '@/lib/auth/email-guard';
import { getDb, schema } from '@/lib/db';
import { isProductOrderableBySeason } from '@/lib/catalog/seasonal';
import { getEnv } from '@/lib/env';
import { releaseHeldMtoReservations } from '@/lib/checkout/made-to-order';
import { allocateFefoBatches } from '@/lib/ledger/fefo';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import {
  getDomesticShippingRules,
  getPaymentSupportSettingsUncached,
  resolveAvailablePaymentMethods,
  resolveSelectedPaymentMode,
} from '@/lib/settings/storefront-settings';
import {
  calculateDomesticDistanceShipping,
  normalizeDispatchMode,
  type DomesticOriginSource,
} from '@/lib/shipping/domestic-rates';
import {
  buildVendorOriginCandidates,
  lookupIndiaPincode,
  resolveZoneOriginCandidate,
} from '@/lib/shipping/india-pincodes';
import {
  allocateProportionalDiscount,
  calculateBillableWeightGrams,
  calculateInvoiceTaxTotals,
  calculateLineGst,
  calculateShippingGst,
  resolveGstStateCode,
} from '@/lib/tax/gst';
import { addDaysIso, getIndianFiscalYearCode, getTodayIstIso } from '@/lib/time/ist';

export const createOrderInputSchema = z.object({
  idempotency_key: z.string().trim().min(8).max(80),
  customer_name: z.string().trim().min(2).max(150),
  customer_email: z.string().trim().email().optional().nullable(),
  customer_phone: z.string().trim().min(8).max(25),
  destination_country_code: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).default('IN'),
  shipping_address: z.object({
    line1: z.string().trim().min(4).max(200),
    line2: z.string().trim().max(200).optional().nullable(),
    landmark: z.string().trim().max(150).optional().nullable(),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    pincode: z.string().trim().min(4).max(12),
  }),
  coupon_code: z.string().trim().max(50).optional().nullable(),
  use_wallet_paise: z.number().int().min(0).default(0),
  is_gift: z.boolean().default(false),
  gift_message: z.string().trim().max(300).optional().nullable(),
  create_account: z.boolean().optional().default(false),
  save_address_label: z.string().trim().min(1).max(40).optional().nullable(),
  payment_method_choice: z.enum(['RAZORPAY', 'MANUAL_UPI']).optional(),
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(30),
});

export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;

export interface CreateOrderResult {
  order_id: string;
  order_number: string;
  payment_status: string;
  payment_mode: 'RAZORPAY' | 'MANUAL_UPI' | 'WALLET';
  grand_total_paise: number;
  wallet_used_paise: number;
  amount_due_paise: number;
  currency: string;
  razorpay_order_id: string | null;
  razorpay_key_id: string | null;
  is_export: boolean;
}

export function isRazorpayConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.NEXT_PUBLIC_RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

async function createRazorpayOrderOutsideTx(input: {
  amountPaise: number;
  currency: string;
  receipt: string;
  orderId: string;
}): Promise<string> {
  const env = getEnv();
  if (!env.NEXT_PUBLIC_RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }
  const authHeader = Buffer.from(
    `${env.NEXT_PUBLIC_RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`,
  ).toString('base64');

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt,
      notes: { order_id: input.orderId, order_number: input.receipt },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => 'unknown');
    throw new Error(`RAZORPAY_ORDER_FAILED:${res.status}:${errText.slice(0, 120)}`);
  }

  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error('RAZORPAY_ORDER_MISSING_ID');
  return json.id;
}

async function compensateFailedOrderCreation(orderId: string) {
  const db = getDb();
  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(and(eq(schema.orders.id, orderId), eq(schema.orders.paymentStatus, 'PENDING')))
      .limit(1);
    if (!order) return;

    const holds = await tx
      .select()
      .from(schema.inventoryReservations)
      .where(
        and(
          eq(schema.inventoryReservations.orderId, orderId),
          eq(schema.inventoryReservations.status, 'HELD'),
        ),
      );

    for (const hold of holds.sort((a, b) => a.batchId.localeCompare(b.batchId))) {
      await tx
        .update(schema.productBatches)
        .set({ reserved: sql`GREATEST(0, ${schema.productBatches.reserved} - ${hold.quantity})` })
        .where(eq(schema.productBatches.id, hold.batchId));

      await tx.insert(schema.inventoryMovements).values({
        batchId: hold.batchId,
        deltaOnHand: 0,
        deltaReserved: -hold.quantity,
        reasonCode: 'RELEASE',
        referenceType: 'ORDER_FAILED',
        referenceId: orderId,
        note: 'Compensated after Razorpay order creation failure',
      });
    }

    await tx
      .update(schema.inventoryReservations)
      .set({ status: 'RELEASED' })
      .where(eq(schema.inventoryReservations.orderId, orderId));

    await releaseHeldMtoReservations(tx, orderId, 'RELEASED');

    // Always reverse held wallet_used_paise on failure (AGENTS.md Invariant #5)
    if (order.walletUsedPaise > 0 && order.userId) {
      await tx.insert(schema.customerWalletEntries).values({
        userId: order.userId,
        entryType: 'ORDER_REVERSAL',
        amountPaise: order.walletUsedPaise,
        referenceType: 'ORDER_FAILED',
        referenceId: orderId,
      });
    }

    // Release any held coupon redemption so a failed Razorpay attempt doesn't burn the customer's coupon
    const failedRedemptions = await tx
      .delete(schema.promotionRedemptions)
      .where(eq(schema.promotionRedemptions.orderId, orderId))
      .returning({ promotionId: schema.promotionRedemptions.promotionId });

    for (const r of failedRedemptions) {
      await tx
        .update(schema.promotions)
        .set({ currentUses: sql`GREATEST(0, ${schema.promotions.currentUses} - 1)` })
        .where(eq(schema.promotions.id, r.promotionId));
    }

    await tx
      .update(schema.orders)
      .set({ paymentStatus: 'FAILED', fulfillmentStatus: 'CANCELLED' })
      .where(eq(schema.orders.id, orderId));

    await tx
      .update(schema.vendorOrders)
      .set({ paymentStatus: 'FAILED', fulfillmentStatus: 'CANCELLED' })
      .where(eq(schema.vendorOrders.orderId, orderId));
  });
}

/**
 * Generates a gapless statutory invoice number (FRF/26-27/000001 or FRF-EXP/26-27/000001)
 * inside an active PostgreSQL transaction using row-locked fiscal_counters.
 */
export async function nextStatutoryDocumentNumber(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  documentType: 'TAX_INVOICE' | 'EXPORT_INVOICE' | 'CREDIT_NOTE',
): Promise<{ fiscalYear: string; documentNumber: string }> {
  const fiscalYear = getIndianFiscalYearCode();
  const rows = await tx.execute(sql`
    INSERT INTO public.fiscal_counters (fiscal_year, document_type, last_seq)
    VALUES (${fiscalYear}, ${documentType}, 1)
    ON CONFLICT (fiscal_year, document_type)
    DO UPDATE SET last_seq = public.fiscal_counters.last_seq + 1
    RETURNING last_seq
  `);
  const seq = Number((rows.rows[0] as { last_seq: number } | undefined)?.last_seq ?? 1);
  const prefix =
    documentType === 'EXPORT_INVOICE'
      ? 'FRF-EXP'
      : documentType === 'CREDIT_NOTE'
        ? 'FRF-CN'
        : 'FRF';
  return {
    fiscalYear,
    documentNumber: `${prefix}/${fiscalYear}/${String(seq).padStart(6, '0')}`,
  };
}

export function isLineEligibleForPromotionScope(
  line: { productId: string; categoryId: string; vendorId: string },
  scope: string,
  scopeIdsJson: string[] | null | undefined,
): boolean {
  if (scope === 'ALL') return true;
  const ids = new Set(scopeIdsJson ?? []);
  if (ids.size === 0) return false;
  if (scope === 'PRODUCT') return ids.has(line.productId);
  if (scope === 'CATEGORY') return ids.has(line.categoryId);
  if (scope === 'VENDOR') return ids.has(line.vendorId);
  return false;
}

export function selectExportShippingSlab<
  T extends { minWeightGrams: number; maxWeightGrams: number },
>(slabs: T[], totalBillableGrams: number): T {
  if (slabs.length === 0) {
    throw new Error('UNSUPPORTED_EXPORT_COUNTRY');
  }
  const sorted = [...slabs].sort((a, b) => a.minWeightGrams - b.minWeightGrams);
  const maxConfiguredGrams = sorted[sorted.length - 1]!.maxWeightGrams;
  if (totalBillableGrams > maxConfiguredGrams) {
    throw new Error(`EXPORT_WEIGHT_LIMIT_EXCEEDED:${totalBillableGrams}:max=${maxConfiguredGrams}`);
  }
  const exact = sorted.find(
    (s) => totalBillableGrams >= s.minWeightGrams && totalBillableGrams <= s.maxWeightGrams,
  );
  if (!exact) {
    throw new Error(`EXPORT_WEIGHT_SLAB_UNMATCHED:${totalBillableGrams}`);
  }
  return exact;
}

export async function createPrepaidOrder(
  input: CreateOrderInput,
  authenticatedUserId: string | null,
): Promise<CreateOrderResult> {
  const db = getDb();
  const env = getEnv();
  const todayIst = getTodayIstIso();
  const isExport = input.destination_country_code !== 'IN';
  const phoneE164 = normalizeShippingPhoneE164(input.customer_phone, input.destination_country_code);

  // Require login first if a guest enters a mobile number or email that already has an account
  if (!authenticatedUserId) {
    const existingAccount = await findExistingAccountByContact({
      phone: phoneE164,
      email: input.customer_email,
      destinationCountryCode: input.destination_country_code,
    });
    if (existingAccount.exists) {
      throw new Error('EXISTING_ACCOUNT_LOGIN_REQUIRED');
    }
  }

  // 1. Idempotency check (with lazy Razorpay order backfill outside tx)
  const [existingOrder] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.idempotencyKey, input.idempotency_key))
    .limit(1);

  const razorpayConfigured = isRazorpayConfigured();
  const paymentSettings = await getPaymentSupportSettingsUncached();
  const paymentAvailability = resolveAvailablePaymentMethods({
    settings: paymentSettings,
    razorpayConfigured,
  });

  if (existingOrder) {
    // Never return a closed/failed/cancelled order on idempotent retry — force a fresh attempt
    if (
      existingOrder.paymentStatus === 'FAILED' ||
      existingOrder.paymentStatus === 'EXPIRED' ||
      existingOrder.fulfillmentStatus === 'CANCELLED'
    ) {
      throw new Error('ORDER_IDEMPOTENCY_CLOSED: Previous checkout attempt expired or failed. Please try again.');
    }

    const existingIsManual =
      existingOrder.paymentMethod === 'MANUAL_UPI' || existingOrder.paymentMethod === 'MANUAL_BANK';
    let rzpId = existingOrder.razorpayOrderId;
    if (
      !existingIsManual &&
      razorpayConfigured &&
      existingOrder.paymentStatus === 'PENDING' &&
      existingOrder.amountDuePaise > 0 &&
      !rzpId
    ) {
      rzpId = await createRazorpayOrderOutsideTx({
        amountPaise: existingOrder.amountDuePaise,
        currency: existingOrder.presentmentCurrency,
        receipt: existingOrder.orderNumber,
        orderId: existingOrder.id,
      });
      await db
        .update(schema.orders)
        .set({ razorpayOrderId: rzpId })
        .where(eq(schema.orders.id, existingOrder.id));
    }
    return {
      order_id: existingOrder.id,
      order_number: existingOrder.orderNumber,
      payment_status: existingOrder.paymentStatus,
      payment_mode:
        existingOrder.amountDuePaise === 0
          ? 'WALLET'
          : existingIsManual
            ? 'MANUAL_UPI'
            : razorpayConfigured
              ? 'RAZORPAY'
              : 'MANUAL_UPI',
      grand_total_paise: existingOrder.grandTotalPaise,
      wallet_used_paise: existingOrder.walletUsedPaise,
      amount_due_paise: existingOrder.amountDuePaise,
      currency: existingOrder.presentmentCurrency,
      razorpay_order_id: rzpId,
      razorpay_key_id: env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? null,
      is_export: existingOrder.isExport,
    };
  }

  // Strictly enforce admin-configured checkout payment method toggles on server
  const selectedPaymentMode = resolveSelectedPaymentMode({
    requestedMethod: input.payment_method_choice ?? null,
    availability: paymentAvailability,
  });
  const useRazorpay = selectedPaymentMode === 'RAZORPAY';

  // Validate domestic GST state before opening transaction
  if (!isExport && !resolveGstStateCode(input.shipping_address.state)) {
    throw new Error('INVALID_INDIAN_STATE');
  }

  // Load cached domestic distance-slab rules outside the DB transaction (avoids nested pool acquisition)
  const domesticRules = isExport ? null : await getDomesticShippingRules();

  // 2. Short atomic PostgreSQL transaction (NO external HTTP calls inside!)
  const committedResult = await db.transaction(async (tx) => {
    // 2a. Expand any virtual bundles into component variants
    const requestedVariantIds = input.items.map((i) => i.variant_id);
    const bundleRows = await tx
      .select({
        bundle: schema.bundles,
        item: schema.bundleItems,
      })
      .from(schema.bundles)
      .innerJoin(schema.bundleItems, eq(schema.bundleItems.bundleId, schema.bundles.id))
      .where(
        and(
          inArray(schema.bundles.productVariantId, requestedVariantIds),
          eq(schema.bundles.isActive, true),
        ),
      );

    const bundleComponentsByVariant = new Map<
      string,
      Array<{ bundleId: string; componentVariantId: string; quantity: number }>
    >();
    for (const row of bundleRows) {
      const list = bundleComponentsByVariant.get(row.bundle.productVariantId) ?? [];
      list.push({
        bundleId: row.bundle.id,
        componentVariantId: row.item.componentVariantId,
        quantity: row.item.quantity,
      });
      bundleComponentsByVariant.set(row.bundle.productVariantId, list);
    }

    const expandedDemand: Array<{
      variantId: string;
      quantity: number;
      bundleId: string | null;
    }> = [];
    for (const item of input.items) {
      const comps = bundleComponentsByVariant.get(item.variant_id);
      if (comps && comps.length > 0) {
        for (const c of comps) {
          expandedDemand.push({
            variantId: c.componentVariantId,
            quantity: c.quantity * item.quantity,
            bundleId: c.bundleId,
          });
        }
      } else {
        expandedDemand.push({
          variantId: item.variant_id,
          quantity: item.quantity,
          bundleId: null,
        });
      }
    }

    const allVariantIds = Array.from(
      new Set([...expandedDemand.map((d) => d.variantId), ...requestedVariantIds]),
    );
    const catalogRows = await tx
      .select({
        variant: schema.productVariants,
        product: schema.products,
        vendor: schema.vendors,
        profile: schema.shippingProfiles,
      })
      .from(schema.productVariants)
      .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .innerJoin(
        schema.shippingProfiles,
        eq(schema.productVariants.shippingProfileId, schema.shippingProfiles.id),
      )
      .where(
        and(
          inArray(schema.productVariants.id, allVariantIds),
          eq(schema.productVariants.isActive, true),
          eq(schema.products.approvalStatus, 'APPROVED'),
          isNull(schema.products.deletedAt),
          eq(schema.vendors.status, 'ACTIVE'),
        ),
      );

    const catalogByVariant = new Map(catalogRows.map((r) => [r.variant.id, r]));
    for (const requestedVariantId of requestedVariantIds) {
      if (
        bundleComponentsByVariant.has(requestedVariantId) &&
        catalogByVariant.get(requestedVariantId)?.variant.isMadeToOrder
      ) {
        throw new Error('MTO_BUNDLE_UNSUPPORTED');
      }
    }
    for (const d of expandedDemand) {
      const meta = catalogByVariant.get(d.variantId);
      if (!meta) throw new Error(`PRODUCT_UNAVAILABLE:${d.variantId}`);
      if (!isProductOrderableBySeason(meta.product, todayIst)) {
        throw new Error(`SEASONAL_WINDOW_CLOSED:${meta.product.slug}`);
      }
      if (isExport) {
        const restricted = meta.product.restrictedCountryCodes ?? [];
        if (!meta.product.isExportEligible || restricted.includes(input.destination_country_code)) {
          throw new Error(`EXPORT_RESTRICTED:${meta.product.slug}`);
        }
      }
    }

    // 2b. Load candidate batches & run FEFO multi-batch allocation
    const allBatches = await tx
      .select()
      .from(schema.productBatches)
      .where(
        and(
          inArray(schema.productBatches.variantId, allVariantIds),
          eq(schema.productBatches.status, 'ACTIVE'),
        ),
      )
      .orderBy(asc(schema.productBatches.expiryDate), asc(schema.productBatches.id));

    const mtoWindows = await tx
      .select()
      .from(schema.madeToOrderWindows)
      .where(
        and(
          inArray(schema.madeToOrderWindows.variantId, allVariantIds),
          eq(schema.madeToOrderWindows.status, 'OPEN'),
        ),
      )
      .orderBy(asc(schema.madeToOrderWindows.id));
    const mtoWindowByVariant = new Map(mtoWindows.map((window) => [window.variantId, window]));

    const batchesByVariant = new Map<string, typeof allBatches>();
    for (const b of allBatches) {
      const list = batchesByVariant.get(b.variantId) ?? [];
      list.push(b);
      batchesByVariant.set(b.variantId, list);
    }

    interface PlannedLine {
      meta: (typeof catalogRows)[number];
      bundleId: string | null;
      batchId: string | null;
      batchCode: string | null;
      harvestDate: string | null;
      madeToOrderWindowId: string | null;
      isMadeToOrder: boolean;
      madeToOrderDispatchBy: string | null;
      shelfLifeDays: number;
      quantity: number;
      lineSubtotalPaise: number;
    }

    const plannedLines: PlannedLine[] = [];
    const batchQtyTotals = new Map<string, number>();
    const mtoWindowQtyTotals = new Map<string, { variantId: string; quantity: number }>();

    for (const demand of expandedDemand) {
      const meta = catalogByVariant.get(demand.variantId)!;
      if (meta.variant.isMadeToOrder) {
        if (isExport) throw new Error(`MTO_DOMESTIC_ONLY:${meta.product.slug}`);
        if (demand.bundleId) throw new Error(`MTO_BUNDLE_UNSUPPORTED:${meta.product.slug}`);

        const window = mtoWindowByVariant.get(demand.variantId);
        if (!window) throw new Error(`MTO_WINDOW_CLOSED:${meta.product.slug}`);

        const heldQuantity = mtoWindowQtyTotals.get(window.id)?.quantity ?? 0;
        const available = window.capacity - window.reserved - window.committed - heldQuantity;
        if (available < demand.quantity) {
          throw new Error(`MTO_CAPACITY_EXCEEDED:${meta.product.slug}`);
        }

        mtoWindowQtyTotals.set(window.id, {
          variantId: demand.variantId,
          quantity: heldQuantity + demand.quantity,
        });
        plannedLines.push({
          meta,
          bundleId: null,
          batchId: null,
          batchCode: null,
          harvestDate: null,
          madeToOrderWindowId: window.id,
          isMadeToOrder: true,
          madeToOrderDispatchBy: addDaysIso(todayIst, meta.variant.madeToOrderDispatchDays),
          shelfLifeDays: meta.product.shelfLifeDays,
          quantity: demand.quantity,
          lineSubtotalPaise: meta.variant.salePricePaise * demand.quantity,
        });
        continue;
      }

      const candidates = (batchesByVariant.get(demand.variantId) ?? []).map((b) => ({
        id: b.id,
        batchCode: b.batchCode,
        harvestDate: b.harvestDate,
        expiryDate: b.expiryDate,
        available: b.onHand - b.reserved - (batchQtyTotals.get(b.id) ?? 0),
        status: b.status as 'ACTIVE' | 'DEPLETED' | 'EXPIRED' | 'RECALLED',
      }));

      const allocations = allocateFefoBatches({
        batches: candidates,
        requestedQuantity: demand.quantity,
        minShippableDays: isExport ? meta.product.minShippableDaysIntl : meta.product.minShippableDays,
        todayIso: todayIst,
      });

      for (const alloc of allocations) {
        batchQtyTotals.set(alloc.batchId, (batchQtyTotals.get(alloc.batchId) ?? 0) + alloc.quantity);
        plannedLines.push({
          meta,
          bundleId: demand.bundleId,
          batchId: alloc.batchId,
          batchCode: alloc.batchCode,
          harvestDate: alloc.harvestDate,
          madeToOrderWindowId: null,
          isMadeToOrder: false,
          madeToOrderDispatchBy: null,
          shelfLifeDays: meta.product.shelfLifeDays,
          quantity: alloc.quantity,
          lineSubtotalPaise: meta.variant.salePricePaise * alloc.quantity,
        });
      }
    }

    // 2c. Conditional atomic stock reservation sorted by batchId ASC (zero deadlocks, zero oversell)
    const sortedBatchEntries = Array.from(batchQtyTotals.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [batchId, qty] of sortedBatchEntries) {
      const updated = await tx
        .update(schema.productBatches)
        .set({ reserved: sql`${schema.productBatches.reserved} + ${qty}` })
        .where(
          and(
            eq(schema.productBatches.id, batchId),
            eq(schema.productBatches.status, 'ACTIVE'),
            sql`(${schema.productBatches.onHand} - ${schema.productBatches.reserved}) >= ${qty}`,
          ),
        )
        .returning({ id: schema.productBatches.id });

      if (updated.length === 0) {
        throw new Error('CONCURRENT_OUT_OF_STOCK');
      }
    }

    // 2d. Compute subtotal & optional non-stackable coupon with row lock, scope enforcement & atomic usage increment
    const subtotalPaise = plannedLines.reduce((sum, l) => sum + l.lineSubtotalPaise, 0);
    let totalDiscountPaise = 0;
    let appliedPromo: typeof schema.promotions.$inferSelect | null = null;
    let eligibleLineIndices: number[] = plannedLines.map((_, idx) => idx);

    if (input.coupon_code && input.coupon_code.trim().length > 0) {
      const codeUpper = input.coupon_code.trim().toUpperCase();
      const now = new Date();
      const [promoCandidate] = await tx
        .select()
        .from(schema.promotions)
        .where(
          and(
            sql`UPPER(${schema.promotions.code}) = ${codeUpper}`,
            eq(schema.promotions.isActive, true),
            lte(schema.promotions.startsAt, now),
            gte(schema.promotions.endsAt, now),
          ),
        )
        .limit(1);

      if (!promoCandidate) throw new Error('INVALID_OR_EXPIRED_COUPON');

      // Lock promotion row FOR UPDATE so concurrent checkouts serialize per-user & global limits cleanly
      await tx.execute(
        sql`SELECT id FROM public.promotions WHERE id = ${promoCandidate.id} FOR UPDATE`,
      );
      const [promo] = await tx
        .select()
        .from(schema.promotions)
        .where(eq(schema.promotions.id, promoCandidate.id))
        .limit(1);
      if (!promo || !promo.isActive) throw new Error('INVALID_OR_EXPIRED_COUPON');

      // Enforce promotion scope (ALL / CATEGORY / PRODUCT / VENDOR) against resolved cart lines
      eligibleLineIndices = plannedLines
        .map((line, idx) =>
          isLineEligibleForPromotionScope(
            {
              productId: line.meta.product.id,
              categoryId: line.meta.product.categoryId,
              vendorId: line.meta.vendor.id,
            },
            promo.scope,
            promo.scopeIdsJson,
          )
            ? idx
            : -1,
        )
        .filter((idx) => idx >= 0);

      const eligibleSubtotalPaise = eligibleLineIndices.reduce(
        (sum, idx) => sum + plannedLines[idx]!.lineSubtotalPaise,
        0,
      );
      if (eligibleSubtotalPaise === 0) {
        throw new Error('COUPON_NOT_APPLICABLE_TO_ITEMS');
      }
      if (eligibleSubtotalPaise < promo.minCartPaise) {
        throw new Error(`COUPON_MIN_CART_NOT_MET:${promo.minCartPaise}`);
      }

      if (promo.usageLimitPerUser) {
        if (!authenticatedUserId) {
          throw new Error('COUPON_LOGIN_REQUIRED_FOR_PER_USER_LIMIT');
        }
        const [usedByUser] = await tx
          .select({ cnt: sql<number>`count(*)::int` })
          .from(schema.promotionRedemptions)
          .where(
            and(
              eq(schema.promotionRedemptions.promotionId, promo.id),
              or(
                eq(schema.promotionRedemptions.userId, authenticatedUserId),
                eq(schema.promotionRedemptions.customerPhoneE164, phoneE164),
              ),
            ),
          );
        if ((usedByUser?.cnt ?? 0) >= promo.usageLimitPerUser) {
          throw new Error('COUPON_PER_USER_LIMIT_REACHED');
        }
      }

      const promoLock = await tx
        .update(schema.promotions)
        .set({ currentUses: sql`${schema.promotions.currentUses} + 1` })
        .where(
          and(
            eq(schema.promotions.id, promo.id),
            sql`(${schema.promotions.usageLimitTotal} IS NULL OR ${schema.promotions.currentUses} < ${schema.promotions.usageLimitTotal})`,
          ),
        )
        .returning({ id: schema.promotions.id });

      if (promoLock.length === 0) throw new Error('COUPON_USAGE_LIMIT_EXCEEDED');

      if (promo.type === 'PERCENT_OFF') {
        const raw = Math.floor((eligibleSubtotalPaise * promo.value) / 10000);
        totalDiscountPaise = promo.maxDiscountPaise ? Math.min(raw, promo.maxDiscountPaise) : raw;
      } else if (promo.type === 'FLAT_OFF') {
        totalDiscountPaise = Math.min(promo.value, eligibleSubtotalPaise);
      }
      appliedPromo = promo;
    }

    // 2e. Enforce PIN/local-fresh serviceability, weight caps & export batch attachment inside tx
    let totalBillableGrams = 0;
    let maxDomesticBaseFee = 0;
    let minFreeAbove: number | null = null;
    let requiresLocalFresh = false;
    const gstRates: number[] = [];
    for (const line of plannedLines) {
      totalBillableGrams +=
        calculateBillableWeightGrams({
          deadWeightGrams: line.meta.variant.grossWeightGrams,
          lengthCm: line.meta.variant.lengthCm,
          widthCm: line.meta.variant.widthCm,
          heightCm: line.meta.variant.heightCm,
          isExport,
        }) * line.quantity;
      gstRates.push(line.meta.variant.gstRateBps);
      if (line.meta.profile.requiresLocal) requiresLocalFresh = true;
      if (line.meta.profile.baseFeePaise > maxDomesticBaseFee) {
        maxDomesticBaseFee = line.meta.profile.baseFeePaise;
      }
      if (line.meta.profile.freeAbovePaise != null) {
        minFreeAbove =
          minFreeAbove === null
            ? line.meta.profile.freeAbovePaise
            : Math.max(minFreeAbove, line.meta.profile.freeAbovePaise);
      }
    }

    let shippingFeePaise = 0;
    let exportBatchId: string | null = null;
    let domesticShippingMeta: {
      shipping_dispatch_mode: 'MANUAL' | 'SHIPROCKET';
      shipping_carrier_label: string;
      shipping_distance_km: number | null;
      shipping_slab_label: string | null;
      shipping_origin_source: DomesticOriginSource;
      shipping_origin_pincode: string | null;
    } | null = null;

    if (!isExport) {
      const normalizedPin = input.shipping_address.pincode.trim();
      const [pinRow] = await tx
        .select()
        .from(schema.serviceablePincodes)
        .where(eq(schema.serviceablePincodes.pincode, normalizedPin))
        .limit(1);

      if (!pinRow) {
        throw new Error(`PINCODE_NOT_SERVICEABLE:${normalizedPin}`);
      }
      if (requiresLocalFresh && !pinRow.localFreshOk) {
        throw new Error(`LOCAL_FRESH_NOT_SERVICEABLE:${normalizedPin}`);
      }

      const dispatchMode = normalizeDispatchMode(pinRow.dispatchMode);
      const destGeo = lookupIndiaPincode(pinRow.pincode);
      const zoneOrigin = resolveZoneOriginCandidate(pinRow);
      const vendorOrigins = buildVendorOriginCandidates(
        plannedLines.map((line) => ({
          pickupPincode: line.meta.vendor.pickupPincode,
          village: line.meta.vendor.village,
          businessName: line.meta.vendor.businessName,
        })),
      );

      const calc = calculateDomesticDistanceShipping({
        rules: domesticRules!,
        dispatchMode,
        destinationLatLng: destGeo ? { lat: destGeo.lat, lng: destGeo.lng } : null,
        originLatLng: zoneOrigin ? { lat: zoneOrigin.lat, lng: zoneOrigin.lng } : null,
        originPincode: zoneOrigin?.pincode ?? null,
        originLabel: zoneOrigin?.label ?? null,
        vendorOrigins,
        subtotalPaise,
        fallbackBaseFeePaise: maxDomesticBaseFee,
        fallbackFreeAbovePaise: minFreeAbove,
        hasFreeShippingCoupon: appliedPromo?.type === 'FREE_SHIPPING',
      });

      shippingFeePaise = calc.shippingFeePaise;
      domesticShippingMeta = {
        shipping_dispatch_mode: calc.dispatchMode,
        shipping_carrier_label: calc.carrierLabel,
        shipping_distance_km: calc.distanceKm,
        shipping_slab_label: calc.matchedSlabLabel,
        shipping_origin_source: calc.originSource,
        shipping_origin_pincode: calc.originPincode,
      };
    } else {
      const zoneRates = await tx
        .select()
        .from(schema.shippingZoneRates)
        .where(eq(schema.shippingZoneRates.isActive, true))
        .orderBy(asc(schema.shippingZoneRates.minWeightGrams));
      const matched = zoneRates.filter((r) =>
        (r.countryCodesJson ?? []).includes(input.destination_country_code),
      );
      if (matched.length === 0) {
        throw new Error(`UNSUPPORTED_EXPORT_COUNTRY:${input.destination_country_code}`);
      }
      const slab = selectExportShippingSlab(matched, totalBillableGrams);
      if (subtotalPaise < slab.minOrderPaise) {
        throw new Error(`EXPORT_MIN_ORDER_NOT_MET:${slab.minOrderPaise}`);
      }
      shippingFeePaise =
        slab.freeAbovePaise && subtotalPaise >= slab.freeAbovePaise ? 0 : slab.baseRatePaise;

      const [openBatch] = await tx
        .select()
        .from(schema.exportDispatchBatches)
        .where(
          and(
            eq(schema.exportDispatchBatches.corridor, slab.corridor),
            eq(schema.exportDispatchBatches.status, 'OPEN'),
          ),
        )
        .orderBy(asc(schema.exportDispatchBatches.cutoffAt))
        .limit(1);
      if (!openBatch) throw new Error('NO_OPEN_WEEKLY_EXPORT_BATCH');
      exportBatchId = openBatch.id;
    }

    const { shippingGstRateBps, shippingTaxPaise } = calculateShippingGst({
      shippingFeePaise,
      itemGstRatesBps: gstRates,
      isExport,
    });

    // 2f. Proportional discount ONLY across promotion-eligible lines & integer GST per line
    const eligibleDiscountShares = allocateProportionalDiscount(
      eligibleLineIndices.map((idx) => plannedLines[idx]!.lineSubtotalPaise),
      totalDiscountPaise,
    );
    const lineDiscounts = plannedLines.map(() => 0);
    eligibleLineIndices.forEach((lineIdx, pos) => {
      lineDiscounts[lineIdx] = eligibleDiscountShares[pos] ?? 0;
    });

    const computedLines = plannedLines.map((line, idx) => {
      const disc = lineDiscounts[idx] ?? 0;
      const lineTotal = line.lineSubtotalPaise - disc;
      const gst = calculateLineGst({
        lineTotalPaise: lineTotal,
        gstRateBps: line.meta.variant.gstRateBps,
        originState: line.meta.vendor.stateCode || line.meta.vendor.state,
        destinationState: input.shipping_address.state,
        isExport,
      });
      return { ...line, discountPaise: disc, gst };
    });

    const itemTaxTotalPaise = computedLines.reduce((sum, l) => sum + l.gst.gstAmountPaise, 0);
    const taxTotalPaise = itemTaxTotalPaise + shippingTaxPaise;
    const grandTotalPaise = subtotalPaise - totalDiscountPaise + shippingFeePaise;

    // 2g. Lock & verify customer wallet balance if wallet redemption requested
    let walletUsedPaise = 0;
    if (input.use_wallet_paise > 0) {
      if (!authenticatedUserId) throw new Error('AUTH_REQUIRED_FOR_WALLET');
      await tx.execute(sql`SELECT id FROM public.users WHERE id = ${authenticatedUserId} FOR UPDATE`);
      // Balance = SUM(amount_paise) across ALL rows (AGENTS.md Invariant #5)
      const [bal] = await tx
        .select({ total: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint` })
        .from(schema.customerWalletEntries)
        .where(eq(schema.customerWalletEntries.userId, authenticatedUserId));
      const availableWallet = Math.max(0, Number(bal?.total ?? 0));
      walletUsedPaise = Math.min(input.use_wallet_paise, availableWallet, grandTotalPaise);
    }

    const amountDuePaise = grandTotalPaise - walletUsedPaise;
    const isZeroDueWalletOrder = amountDuePaise === 0;

    // 2h. Generate non-blocking customer order number
    const seqRes = await tx.execute(sql`SELECT nextval('public.seq_order_number') AS seq`);
    const seqVal = Number((seqRes.rows[0] as { seq: string | number } | undefined)?.seq ?? 1);
    const year = todayIst.slice(0, 4);
    const orderNumber = `FRF-${year}-${String(seqVal).padStart(6, '0')}`;

    const [createdOrder] = await tx
      .insert(schema.orders)
      .values({
        orderNumber,
        idempotencyKey: input.idempotency_key,
        source: 'WEB',
        userId: authenticatedUserId,
        customerName: input.customer_name,
        customerEmail: input.customer_email ?? null,
        customerPhoneE164: phoneE164,
        shippingAddressJson: {
          ...input.shipping_address,
          country: input.destination_country_code,
        },
        isExport,
        destinationCountryCode: input.destination_country_code,
        exportBatchId,
        incoterm: isExport ? 'DDU' : null,
        presentmentCurrency: 'INR',
        isGift: input.is_gift,
        giftMessage: input.gift_message ?? null,
        subtotalPaise,
        discountPaise: totalDiscountPaise,
        shippingFeePaise,
        shippingGstRateBps,
        shippingTaxPaise,
        walletUsedPaise,
        taxTotalPaise,
        grandTotalPaise,
        amountDuePaise,
        couponCodeSnapshot: appliedPromo?.code ?? null,
        paymentMethod: isZeroDueWalletOrder
          ? 'WALLET'
          : useRazorpay
            ? null
            : 'MANUAL_UPI',
        paymentStatus: isZeroDueWalletOrder ? 'PAID' : 'PENDING',
        fulfillmentStatus:
          isZeroDueWalletOrder && isExport ? 'BATCHED_FOR_EXPORT' : 'UNFULFILLED',
        paidAt: isZeroDueWalletOrder ? new Date() : null,
        attributionJson: (() => {
          const attr: Record<string, unknown> = {
            ...(domesticShippingMeta ?? {}),
          };
          if (!authenticatedUserId && input.create_account) {
            attr.guest_account_requested = true;
            attr.guest_address_label = input.save_address_label?.trim() || 'Home';
          }
          return Object.keys(attr).length > 0
            ? (attr as unknown as typeof schema.orders.$inferInsert.attributionJson)
            : undefined;
        })(),
      })
      .returning();

    if (!createdOrder) throw new Error('ORDER_INSERT_FAILED');

    // 2i. Group lines into vendor_orders & write immutable order_items snapshots
    const linesByVendor = new Map<string, typeof computedLines>();
    for (const line of computedLines) {
      const vid = line.meta.vendor.id;
      const list = linesByVendor.get(vid) ?? [];
      list.push(line);
      linesByVendor.set(vid, list);
    }

    let vendorIdx = 1;
    for (const [vendorId, vLines] of linesByVendor.entries()) {
      const vendor = vLines[0]!.meta.vendor;
      const vSub = vLines.reduce((s, l) => s + l.lineSubtotalPaise, 0);
      const vDisc = vLines.reduce((s, l) => s + l.discountPaise, 0);
      const vVendorDisc = appliedPromo?.fundedBy === 'VENDOR' ? vDisc : 0;
      const commissionPaise = Math.round(((vSub - vVendorDisc) * vendor.commissionBps) / 10000);
      const netPayablePaise = Math.max(0, vSub - vVendorDisc - commissionPaise);

      const [vo] = await tx
        .insert(schema.vendorOrders)
        .values({
          orderId: createdOrder.id,
          vendorId,
          subOrderNumber: `${orderNumber}-V${vendorIdx++}`,
          // International orders ALWAYS consolidate at hub (AGENTS.md Invariant #7)
          fulfillmentMode: isExport ? 'HUB_CONSOLIDATED' : vendor.fulfillmentMode,
          subtotalPaise: vSub,
          discountPaise: vDisc,
          vendorDiscountPaise: vVendorDisc,
          commissionBps: vendor.commissionBps,
          commissionPaise,
          netPayablePaise,
          paymentStatus: isZeroDueWalletOrder ? 'PAID' : 'PENDING',
          fulfillmentStatus:
            isZeroDueWalletOrder && isExport ? 'BATCHED_FOR_EXPORT' : 'UNFULFILLED',
        })
        .returning();

      for (const line of vLines) {
        await tx.insert(schema.orderItems).values({
          orderId: createdOrder.id,
          vendorOrderId: vo!.id,
          productId: line.meta.product.id,
          variantId: line.meta.variant.id,
          batchId: line.batchId,
          madeToOrderWindowId: line.madeToOrderWindowId,
          isMadeToOrder: line.isMadeToOrder,
          madeToOrderDispatchBySnapshot: line.madeToOrderDispatchBy,
          shelfLifeDaysSnapshot: line.shelfLifeDays,
          bundleId: line.bundleId,
          quantity: line.quantity,
          productTitleSnapshot: line.meta.product.title,
          variantLabelSnapshot: line.meta.variant.label,
          skuSnapshot: line.meta.variant.sku,
          vendorNameSnapshot: vendor.businessName,
          batchCodeSnapshot: line.batchCode,
          harvestDateSnapshot: line.harvestDate,
          hsnCode: line.meta.variant.hsnCode,
          gstRateBps: line.meta.variant.gstRateBps,
          unitPricePaise: line.meta.variant.salePricePaise,
          discountPaise: line.discountPaise,
          taxableValuePaise: line.gst.taxableValuePaise,
          gstAmountPaise: line.gst.gstAmountPaise,
          cgstPaise: line.gst.cgstPaise,
          sgstPaise: line.gst.sgstPaise,
          igstPaise: line.gst.igstPaise,
          lineTotalPaise: line.gst.lineTotalPaise,
        });
      }
    }

    // 2j. Persist reservations + movements (24h hold for Manual UPI/Bank; 15m for Razorpay)
    const holdDurationMs = useRazorpay ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + holdDurationMs);
    for (const [batchId, qty] of sortedBatchEntries) {
      await tx.insert(schema.inventoryReservations).values({
        orderId: createdOrder.id,
        batchId,
        quantity: qty,
        status: isZeroDueWalletOrder ? 'COMMITTED' : 'HELD',
        expiresAt,
      });

      if (isZeroDueWalletOrder) {
        await tx
          .update(schema.productBatches)
          .set({
            onHand: sql`${schema.productBatches.onHand} - ${qty}`,
            reserved: sql`${schema.productBatches.reserved} - ${qty}`,
          })
          .where(eq(schema.productBatches.id, batchId));

        await tx.insert(schema.inventoryMovements).values({
          batchId,
          deltaOnHand: -qty,
          deltaReserved: 0,
          reasonCode: 'SALE_COMMIT',
          referenceType: 'ORDER',
          referenceId: createdOrder.id,
          note: '100% wallet prepaid order committed',
        });
      } else {
        await tx.insert(schema.inventoryMovements).values({
          batchId,
          deltaOnHand: 0,
          deltaReserved: qty,
          reasonCode: 'RESERVE',
          referenceType: 'ORDER',
          referenceId: createdOrder.id,
          note: useRazorpay
            ? '15-min checkout reservation hold'
            : '24-hour manual UPI/Bank reservation hold',
        });
      }
    }
    for (const [windowId, reservation] of Array.from(mtoWindowQtyTotals.entries()).sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      const reserved = await tx
        .update(schema.madeToOrderWindows)
        .set({ reserved: sql`${schema.madeToOrderWindows.reserved} + ${reservation.quantity}` })
        .where(
          and(
            eq(schema.madeToOrderWindows.id, windowId),
            eq(schema.madeToOrderWindows.status, 'OPEN'),
            sql`(${schema.madeToOrderWindows.capacity} - ${schema.madeToOrderWindows.reserved} - ${schema.madeToOrderWindows.committed}) >= ${reservation.quantity}`,
          ),
        )
        .returning({ id: schema.madeToOrderWindows.id });
      if (reserved.length === 0) throw new Error('CONCURRENT_MTO_CAPACITY');

      await tx.insert(schema.madeToOrderReservations).values({
        orderId: createdOrder.id,
        windowId,
        variantId: reservation.variantId,
        quantity: reservation.quantity,
        status: isZeroDueWalletOrder ? 'COMMITTED' : 'HELD',
        expiresAt,
      });

      if (isZeroDueWalletOrder) {
        await tx
          .update(schema.madeToOrderWindows)
          .set({
            reserved: sql`${schema.madeToOrderWindows.reserved} - ${reservation.quantity}`,
            committed: sql`${schema.madeToOrderWindows.committed} + ${reservation.quantity}`,
            status: sql`CASE WHEN ${schema.madeToOrderWindows.committed} + ${reservation.quantity} >= ${schema.madeToOrderWindows.capacity} THEN 'COMPLETED' ELSE ${schema.madeToOrderWindows.status} END`,
            closedAt: sql`CASE WHEN ${schema.madeToOrderWindows.committed} + ${reservation.quantity} >= ${schema.madeToOrderWindows.capacity} THEN NOW() ELSE ${schema.madeToOrderWindows.closedAt} END`,
          })
          .where(eq(schema.madeToOrderWindows.id, windowId));
      }
    }

    if (walletUsedPaise > 0 && authenticatedUserId) {
      await tx.insert(schema.customerWalletEntries).values({
        userId: authenticatedUserId,
        entryType: 'ORDER_REDEMPTION',
        amountPaise: -walletUsedPaise,
        referenceType: 'ORDER',
        referenceId: createdOrder.id,
      });
    }

    if (appliedPromo) {
      await tx.insert(schema.promotionRedemptions).values({
        promotionId: appliedPromo.id,
        orderId: createdOrder.id,
        userId: authenticatedUserId,
        customerPhoneE164: phoneE164,
        discountPaise: totalDiscountPaise,
      });
    }

    let outboxEventId: string | null = null;
    if (isZeroDueWalletOrder) {
      const docType = isExport ? 'EXPORT_INVOICE' : 'TAX_INVOICE';
      const { fiscalYear, documentNumber } = await nextStatutoryDocumentNumber(tx, docType);
      const totals = calculateInvoiceTaxTotals({
        items: computedLines.map((l) => l.gst),
        shippingFeePaise,
        shippingGstRateBps,
        shippingTaxPaise,
        originState: '37',
        destinationState: input.shipping_address.state,
        isExport,
      });

      await tx.insert(schema.invoicesAndCreditNotes).values({
        documentType: docType,
        documentNumber,
        fiscalYear,
        orderId: createdOrder.id,
        destinationCountryCode: input.destination_country_code,
        placeOfSupplyState: input.shipping_address.state,
        placeOfSupplyStateCode: isExport ? null : resolveGstStateCode(input.shipping_address.state),
        originState: 'Andhra Pradesh',
        originStateCode: '37',
        iecCode: isExport ? (env.EXPORT_IEC_CODE ?? null) : null,
        lutNumber: isExport ? (env.EXPORT_LUT_NUMBER ?? null) : null,
        taxableTotalPaise: totals.taxableTotalPaise,
        cgstTotalPaise: totals.cgstTotalPaise,
        sgstTotalPaise: totals.sgstTotalPaise,
        igstTotalPaise: totals.igstTotalPaise,
        grandTotalPaise,
        pdfR2Key: `invoices/${fiscalYear}/${documentNumber.replace(/\//g, '-')}.pdf`,
        commercialInvoiceR2Key: isExport
          ? `invoices/${fiscalYear}/${documentNumber.replace(/\//g, '-')}-commercial.pdf`
          : null,
      });

      const [ev] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'order/paid',
          aggregateType: 'ORDER',
          aggregateId: createdOrder.id,
          payloadJson: { order_id: createdOrder.id, order_number: orderNumber, is_export: isExport },
        })
        .returning({ id: schema.domainOutboxEvents.id });
      outboxEventId = ev?.id ?? null;
    } else if (!useRazorpay) {
      const [ev] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'order/created',
          aggregateType: 'ORDER',
          aggregateId: createdOrder.id,
          payloadJson: {
            order_id: createdOrder.id,
            order_number: orderNumber,
            payment_mode: 'MANUAL_UPI',
            is_export: isExport,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });
      outboxEventId = ev?.id ?? null;
    }

    return { order: createdOrder, outboxEventId };
  });

  const committed = committedResult.order;
  if (committedResult.outboxEventId) {
    scheduleOutboxFlush([committedResult.outboxEventId]);
  }

  // 3. OUTSIDE DB Transaction: Create Razorpay order ONLY when Razorpay is chosen & enabled
  let razorpayOrderId: string | null = null;
  if (committed.amountDuePaise > 0 && useRazorpay) {
    try {
      razorpayOrderId = await createRazorpayOrderOutsideTx({
        amountPaise: committed.amountDuePaise,
        currency: committed.presentmentCurrency,
        receipt: committed.orderNumber,
        orderId: committed.id,
      });
      await db
        .update(schema.orders)
        .set({ razorpayOrderId })
        .where(eq(schema.orders.id, committed.id));
    } catch (err) {
      await compensateFailedOrderCreation(committed.id);
      throw err;
    }
  }

  return {
    order_id: committed.id,
    order_number: committed.orderNumber,
    payment_status: committed.paymentStatus,
    payment_mode:
      committed.amountDuePaise === 0
        ? 'WALLET'
        : useRazorpay
          ? 'RAZORPAY'
          : 'MANUAL_UPI',
    grand_total_paise: committed.grandTotalPaise,
    wallet_used_paise: committed.walletUsedPaise,
    amount_due_paise: committed.amountDuePaise,
    currency: committed.presentmentCurrency,
    razorpay_order_id: razorpayOrderId,
    razorpay_key_id: env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? null,
    is_export: committed.isExport,
  };
}
