import { and, eq, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { Inngest } from 'inngest';
import { releaseHeldMtoReservations } from '@/lib/checkout/made-to-order';
import { getDb, schema } from '@/lib/db';
import { renderComplianceAlertEmail } from '@/lib/email/templates';
import { getEnv } from '@/lib/env';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { dispatchPendingOutboxEvents } from '@/lib/notifications/outbox-dispatcher';
import {
  getPaymentSupportSettings,
  getPlatformComplianceSettingsUncached,
} from '@/lib/settings/storefront-settings';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const inngest = new Inngest({ id: 'first-rain-farms' });

/**
 * 1. Release expired 15-min checkout inventory holds & reverse held wallet credits (LIMIT 50, zero no-op writes)
 */
export const releaseExpiredReservationsCron = inngest.createFunction(
  { id: 'release-expired-reservations', retries: 3, triggers: [{ cron: '*/5 * * * *' }] },
  async () => {
    const db = getDb();
    const expiredPhysicalOrders = await db
      .selectDistinct({ orderId: schema.inventoryReservations.orderId })
      .from(schema.inventoryReservations)
      .where(
        and(
          eq(schema.inventoryReservations.status, 'HELD'),
          lt(schema.inventoryReservations.expiresAt, new Date()),
        ),
      )
      .limit(50);

    const expiredMtoOrders = await db
      .selectDistinct({ orderId: schema.madeToOrderReservations.orderId })
      .from(schema.madeToOrderReservations)
      .where(
        and(
          eq(schema.madeToOrderReservations.status, 'HELD'),
          lt(schema.madeToOrderReservations.expiresAt, new Date()),
        ),
      )
      .limit(50);
    const expiredOrderIds = Array.from(
      new Set([...expiredPhysicalOrders, ...expiredMtoOrders].map((row) => row.orderId)),
    ).slice(0, 50);

    if (expiredOrderIds.length === 0) return { released: 0 };

    let released = 0;
    for (const orderId of expiredOrderIds) {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${orderId} FOR UPDATE`);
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
        await releaseHeldMtoReservations(tx, orderId, 'EXPIRED');

        if (order.walletUsedPaise > 0 && order.userId) {
          await tx.insert(schema.customerWalletEntries).values({
            userId: order.userId,
            entryType: 'ORDER_REVERSAL',
            amountPaise: order.walletUsedPaise,
            referenceType: 'ORDER_EXPIRED',
            referenceId: orderId,
          });
        }

        const expiredRedemptions = await tx
          .delete(schema.promotionRedemptions)
          .where(eq(schema.promotionRedemptions.orderId, orderId))
          .returning({ promotionId: schema.promotionRedemptions.promotionId });

        for (const r of expiredRedemptions) {
          await tx
            .update(schema.promotions)
            .set({ currentUses: sql`GREATEST(0, ${schema.promotions.currentUses} - 1)` })
            .where(eq(schema.promotions.id, r.promotionId));
        }

        await tx
          .update(schema.orders)
          .set({ paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELLED' })
          .where(eq(schema.orders.id, orderId));
        await tx
          .update(schema.vendorOrders)
          .set({ paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELLED' })
          .where(eq(schema.vendorOrders.orderId, orderId));

        const attr = (order.attributionJson ?? null) as {
          manual_utr_submitted?: string;
          manual_payment_marked_paid?: boolean;
        } | null;
        const submittedUtr = attr?.manual_utr_submitted ?? null;
        const isManualOrder =
          order.paymentMethod === 'MANUAL_UPI' ||
          order.paymentMethod === 'MANUAL_BANK' ||
          Boolean(submittedUtr) ||
          attr?.manual_payment_marked_paid === true;

        if (isManualOrder) {
          await tx.insert(schema.domainOutboxEvents).values({
            eventName: 'order/cancelled',
            aggregateType: 'ORDER',
            aggregateId: order.id,
            payloadJson: {
              order_id: order.id,
              order_number: order.orderNumber,
              reason: '24-hour UPI payment reservation window expired',
              expired_automatically: true,
              submitted_utr: submittedUtr,
              marked_paid: attr?.manual_payment_marked_paid === true,
            },
          });
        }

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
  { id: 'settle-eligible-vendor-orders', retries: 3, triggers: [{ cron: '0 * * * *' }] },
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
  { id: 'weekly-export-batch-cutoff', retries: 3, triggers: [{ cron: '0 19 * * 3' }] },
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
  { id: 'fifo-wallet-expiry', retries: 3, triggers: [{ cron: '30 20 * * *' }] },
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
 * 5. Platform FSSAI Expiry Monitor (alerts First Rain Farms admins 30 days before FRF's own
 * FSSAI license expires, plus optional alerts for any co-packer vendor that recorded a license).
 */
export const fssaiComplianceMonitorCron = inngest.createFunction(
  { id: 'fssai-compliance-monitor', retries: 2, triggers: [{ cron: '0 3 * * *' }] },
  async () => {
    const db = getDb();
    const todayIst = getTodayIstIso();
    const warn30 = addDaysIso(todayIst, 30);
    let flagged = 0;

    const [compliance, support] = await Promise.all([
      getPlatformComplianceSettingsUncached(),
      getPaymentSupportSettings(),
    ]);

    if (
      compliance.fssai_license_no &&
      compliance.fssai_expires_at &&
      compliance.fssai_expires_at <= warn30
    ) {
      const appUrl = getEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
      await sendGuardedTransactionalEmail({
        to: support.support_email,
        subject: `[Action Required] First Rain Farms FSSAI License Expiring (${compliance.fssai_expires_at})`,
        html: renderComplianceAlertEmail({
          heading: 'Platform FSSAI License Expiring Soon',
          subtitle: `Expires on ${compliance.fssai_expires_at}`,
          tag: 'Action Required',
          summaryHtml:
            'Please renew the First Rain Farms FSSAI license on FoSCoS and update the expiry date in Admin Settings.',
          details: [
            { label: 'Legal Name', value: compliance.legal_name },
            { label: 'FSSAI License', value: compliance.fssai_license_no },
            { label: 'Expires On', value: compliance.fssai_expires_at },
          ],
          actionLabel: 'Open Admin Settings',
          actionUrl: `${appUrl}/admin/settings`,
        }),
        templateKey: 'platform_fssai_expiry_alert',
        referenceType: 'STOREFRONT_SETTINGS',
      });
      flagged += 1;
    }

    // Optional informational alerts only for co-packers/FPOs that explicitly recorded a license
    const expiringLicensedProducers = await db
      .select()
      .from(schema.vendors)
      .where(
        and(
          eq(schema.vendors.status, 'ACTIVE'),
          isNotNull(schema.vendors.fssaiLicenseNo),
          isNotNull(schema.vendors.fssaiExpiresAt),
          lte(schema.vendors.fssaiExpiresAt, warn30),
        ),
      )
      .limit(50);

    for (const v of expiringLicensedProducers) {
      await sendGuardedTransactionalEmail({
        to: support.support_email,
        subject: `[Info] Optional Producer FSSAI Expiring (${v.fssaiExpiresAt}) — ${v.businessName}`,
        html: renderComplianceAlertEmail({
          heading: 'Producer FSSAI License Expiring',
          subtitle: `${v.businessName} (${v.village})`,
          tag: 'Compliance Notice',
          summaryHtml:
            'An optional producer FSSAI license recorded on file is approaching expiry.',
          details: [
            { label: 'Producer', value: v.businessName },
            { label: 'Village', value: v.village },
            { label: 'FSSAI License', value: v.fssaiLicenseNo ?? '—' },
            { label: 'Expires On', value: v.fssaiExpiresAt ?? '—' },
          ],
        }),
        templateKey: 'vendor_fssai_expiry_alert',
        referenceType: 'VENDOR',
        referenceId: v.id,
      });
      flagged += 1;
    }

    return { flagged };
  },
);

/**
 * 6. Transactional Outbox Dispatcher (processes domain_outbox_events reliably with retries)
 */
export const dispatchOutboxCron = inngest.createFunction(
  { id: 'dispatch-domain-outbox', retries: 3, triggers: [{ cron: '*/2 * * * *' }] },
  async () => {
    const { dispatched } = await dispatchPendingOutboxEvents({ limit: 50 });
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
