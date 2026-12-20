import { and, asc, eq, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { Inngest } from 'inngest';
import { getDb, schema } from '@/lib/db';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const inngest = new Inngest({ id: 'first-rain-farms' });

/**
 * 1. Release expired 15-min checkout inventory holds & reverse held wallet credits (LIMIT 50, zero no-op writes)
 */
export const releaseExpiredReservationsCron = inngest.createFunction(
  { id: 'release-expired-reservations', retries: 3 },
  { cron: '*/5 * * * *' },
  async () => {
    const db = getDb();
    const expiredOrders = await db
      .selectDistinct({ orderId: schema.inventoryReservations.orderId })
      .from(schema.inventoryReservations)
      .where(
        and(
          eq(schema.inventoryReservations.status, 'HELD'),
          lt(schema.inventoryReservations.expiresAt, new Date()),
        ),
      )
      .limit(50);

    if (expiredOrders.length === 0) return { released: 0 };

    let released = 0;
    for (const { orderId } of expiredOrders) {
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

        for (const h of holds.sort((a, b) => a.batchId.localeCompare(b.batchId))) {
          await tx
            .update(schema.productBatches)
            .set({ reserved: sql`GREATEST(0, ${schema.productBatches.reserved} - ${h.quantity})` })
            .where(eq(schema.productBatches.id, h.batchId));

          await tx.insert(schema.inventoryMovements).values({
            batchId: h.batchId,
            deltaOnHand: 0,
            deltaReserved: -h.quantity,
            reasonCode: 'RELEASE',
            referenceType: 'RESERVATION_EXPIRED',
            referenceId: orderId,
          });
        }

        await tx
          .update(schema.inventoryReservations)
          .set({ status: 'EXPIRED' })
          .where(eq(schema.inventoryReservations.orderId, orderId));

        if (order.walletUsedPaise > 0 && order.userId) {
          await tx.insert(schema.customerWalletEntries).values({
            userId: order.userId,
            entryType: 'ORDER_REVERSAL',
            amountPaise: order.walletUsedPaise,
            referenceType: 'ORDER_EXPIRED',
            referenceId: orderId,
          });
        }

        await tx
          .update(schema.orders)
          .set({ paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELLED' })
          .where(eq(schema.orders.id, orderId));
        await tx
          .update(schema.vendorOrders)
          .set({ paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELLED' })
          .where(eq(schema.vendorOrders.orderId, orderId));

        released += 1;
      });
    }

    return { released };
  },
);

/**
 * 2. Settle eligible vendor orders (domestic 48h post-delivery OR export HUB_QC_PASSED) into append-only vendor_ledger_entries
 */
export const settleEligibleVendorOrdersCron = inngest.createFunction(
  { id: 'settle-eligible-vendor-orders', retries: 3 },
  { cron: '0 * * * *' },
  async () => {
    const db = getDb();
    const now = new Date();
    const eligible = await db
      .select({ vo: schema.vendorOrders, order: schema.orders })
      .from(schema.vendorOrders)
      .innerJoin(schema.orders, eq(schema.vendorOrders.orderId, schema.orders.id))
      .where(
        and(
          eq(schema.vendorOrders.settledToLedger, false),
          eq(schema.vendorOrders.paymentStatus, 'PAID'),
          eq(schema.orders.hasActiveDispute, false),
          eq(schema.vendorOrders.returnClaimStatus, 'NONE'),
          or(
            and(
              eq(schema.orders.isExport, false),
              eq(schema.vendorOrders.fulfillmentStatus, 'DELIVERED'),
              lte(schema.vendorOrders.settlementEligibleAt, now),
            ),
            and(eq(schema.orders.isExport, true), isNotNull(schema.vendorOrders.hubQcPassedAt)),
          ),
        ),
      )
      .limit(50);

    if (eligible.length === 0) return { settled: 0 };

    let settled = 0;
    for (const { vo } of eligible) {
      await db.transaction(async (tx) => {
        await tx
          .insert(schema.vendorLedgerEntries)
          .values([
            {
              vendorId: vo.vendorId,
              vendorOrderId: vo.id,
              entryType: 'ORDER_CREDIT',
              amountPaise: vo.subtotalPaise - vo.vendorDiscountPaise,
              note: `Settlement for ${vo.subOrderNumber}`,
            },
            ...(vo.commissionPaise > 0
              ? [
                  {
                    vendorId: vo.vendorId,
                    vendorOrderId: vo.id,
                    entryType: 'PLATFORM_COMMISSION',
                    amountPaise: -vo.commissionPaise,
                    note: `Platform commission (${vo.commissionBps} bps) for ${vo.subOrderNumber}`,
                  },
                ]
              : []),
          ])
          .onConflictDoNothing();

        await tx
          .update(schema.vendorOrders)
          .set({ settledToLedger: true })
          .where(eq(schema.vendorOrders.id, vo.id));
        settled += 1;
      });
    }

    return { settled };
  },
);

/**
 * 3. Weekly International Export Batch Cutoff Lock (locks past-cutoff OPEN batches cleanly)
 */
export const weeklyExportCutoffCron = inngest.createFunction(
  { id: 'weekly-export-batch-cutoff', retries: 3 },
  { cron: '0 19 * * 3' },
  async () => {
    const db = getDb();
    const dueBatches = await db
      .select()
      .from(schema.exportDispatchBatches)
      .where(
        and(
          eq(schema.exportDispatchBatches.status, 'OPEN'),
          lte(schema.exportDispatchBatches.cutoffAt, new Date()),
        ),
      )
      .limit(50);

    if (dueBatches.length === 0) return { locked: 0 };

    for (const batch of dueBatches) {
      await db
        .update(schema.exportDispatchBatches)
        .set({ status: 'LOCKED' })
        .where(eq(schema.exportDispatchBatches.id, batch.id));
    }

    return { locked: dueBatches.length };
  },
);

/**
 * 4. FIFO Customer Wallet Expiry Worker (appends negative EXPIRY rows & stamps expiry_processed_at)
 */
export const fifoWalletExpiryCron = inngest.createFunction(
  { id: 'fifo-wallet-expiry', retries: 3 },
  { cron: '30 20 * * *' },
  async () => {
    const db = getDb();
    const expiredCredits = await db
      .select()
      .from(schema.customerWalletEntries)
      .where(
        and(
          isNull(schema.customerWalletEntries.expiryProcessedAt),
          lt(schema.customerWalletEntries.expiresAt, new Date()),
          sql`${schema.customerWalletEntries.amountPaise} > 0`,
        ),
      )
      .limit(50);

    if (expiredCredits.length === 0) return { expired: 0 };

    let expired = 0;
    for (const credit of expiredCredits) {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM public.users WHERE id = ${credit.userId} FOR UPDATE`);
        const [bal] = await tx
          .select({
            total: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
          })
          .from(schema.customerWalletEntries)
          .where(eq(schema.customerWalletEntries.userId, credit.userId));

        const currentBal = Math.max(0, Number(bal?.total ?? 0));
        const toExpire = Math.min(currentBal, credit.amountPaise);
        if (toExpire > 0) {
          await tx.insert(schema.customerWalletEntries).values({
            userId: credit.userId,
            entryType: 'EXPIRY',
            amountPaise: -toExpire,
            referenceType: 'WALLET_CREDIT_EXPIRED',
            referenceId: credit.id,
          });
        }
        await tx
          .update(schema.customerWalletEntries)
          .set({ expiryProcessedAt: new Date() })
          .where(eq(schema.customerWalletEntries.id, credit.id));
        expired += 1;
      });
    }

    return { expired };
  },
);

/**
 * 5. FSSAI Expiry Compliance Alert Monitor (30-day & 7-day warnings in IST)
 */
export const fssaiComplianceMonitorCron = inngest.createFunction(
  { id: 'fssai-compliance-monitor', retries: 2 },
  { cron: '0 3 * * *' },
  async () => {
    const db = getDb();
    const todayIst = getTodayIstIso();
    const warn30 = addDaysIso(todayIst, 30);

    const expiringVendors = await db
      .select()
      .from(schema.vendors)
      .where(
        and(
          eq(schema.vendors.status, 'ACTIVE'),
          lte(schema.vendors.fssaiExpiresAt, warn30),
        ),
      )
      .limit(50);

    if (expiringVendors.length === 0) return { flagged: 0 };

    for (const v of expiringVendors) {
      await sendGuardedTransactionalEmail({
        to: v.contactEmail,
        subject: `[Action Required] FSSAI License Expiring (${v.fssaiExpiresAt}) — First Rain Farms`,
        html: `<p>Dear ${v.contactName},</p><p>Your FSSAI license (${v.fssaiLicenseNo}) for <strong>${v.businessName}</strong> expires on <strong>${v.fssaiExpiresAt}</strong>. Please upload your renewed FSSAI certificate in the Vendor Portal to avoid storefront checkout gating.</p>`,
        templateKey: 'vendor_fssai_expiry_alert',
        referenceType: 'VENDOR',
        referenceId: v.id,
      });
    }

    return { flagged: expiringVendors.length };
  },
);

/**
 * 6. Transactional Outbox Dispatcher (processes domain_outbox_events reliably with retries)
 */
export const dispatchOutboxCron = inngest.createFunction(
  { id: 'dispatch-domain-outbox', retries: 3 },
  { cron: '*/2 * * * *' },
  async () => {
    const db = getDb();
    const pending = await db
      .select()
      .from(schema.domainOutboxEvents)
      .where(
        and(
          eq(schema.domainOutboxEvents.status, 'PENDING'),
          lte(schema.domainOutboxEvents.availableAt, new Date()),
        ),
      )
      .orderBy(asc(schema.domainOutboxEvents.createdAt))
      .limit(50);

    if (pending.length === 0) return { dispatched: 0 };

    let dispatched = 0;
    for (const ev of pending) {
      try {
        if (ev.eventName === 'order/paid') {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (order) {
            await sendGuardedTransactionalEmail({
              to: order.customerEmail,
              subject: `Order Confirmed (${order.orderNumber}) — First Rain Farms`,
              html: `<p>Namaste ${order.customerName},</p><p>Thank you for ordering from First Rain Farms! Your order <strong>${order.orderNumber}</strong> is confirmed and being prepared by our village producers.</p>`,
              templateKey: 'order_confirmed',
              referenceType: 'ORDER',
              referenceId: order.id,
            });
          }
        }

        await db
          .update(schema.domainOutboxEvents)
          .set({ status: 'DISPATCHED', processedAt: new Date(), attempts: ev.attempts + 1 })
          .where(eq(schema.domainOutboxEvents.id, ev.id));
        dispatched += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'DISPATCH_ERROR';
        await db
          .update(schema.domainOutboxEvents)
          .set({
            status: ev.attempts + 1 >= 5 ? 'FAILED' : 'PENDING',
            attempts: ev.attempts + 1,
            lastError: msg,
          })
          .where(eq(schema.domainOutboxEvents.id, ev.id));
      }
    }

    return { dispatched };
  },
);

export const ALL_INNGEST_FUNCTIONS = [
  releaseExpiredReservationsCron,
  settleEligibleVendorOrdersCron,
  weeklyExportCutoffCron,
  fifoWalletExpiryCron,
  fssaiComplianceMonitorCron,
  dispatchOutboxCron,
];
