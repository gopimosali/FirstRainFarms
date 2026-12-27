import { and, asc, eq, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { Inngest } from 'inngest';
import { getDb, schema } from '@/lib/db';
import {
  renderComplianceAlertEmail,
  renderOpsAlertEmail,
  renderOrderConfirmedEmail,
  renderOrderDeliveredEmail,
  renderRefundProcessedEmail,
} from '@/lib/email/templates';
import { getEnv } from '@/lib/env';
import {
  buildStatutoryInvoiceDataFromRecords,
  renderStatutoryInvoiceHtml,
} from '@/lib/invoices/generator';
import { releaseHeldMtoReservations } from '@/lib/checkout/made-to-order';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import {
  getPaymentSupportSettings,
  getPlatformComplianceSettingsUncached,
} from '@/lib/settings/storefront-settings';
import { putPrivateDocumentBuffer } from '@/lib/storage/r2';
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
    const env = getEnv();
    const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
    const opsInbox = env.RESEND_FROM_EMAIL ?? 'ops@firstrainfarms.com';
    const [platformCompliance, paymentSupport] = await Promise.all([
      getPlatformComplianceSettingsUncached(),
      getPaymentSupportSettings(),
    ]);

    for (const ev of pending) {
      try {
        switch (ev.eventName) {
          case 'order/paid': {
            const [order] = await db
              .select()
              .from(schema.orders)
              .where(eq(schema.orders.id, ev.aggregateId))
              .limit(1);
            if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

            // Generate immutable statutory GST / LUT Export Invoice from order + order_items snapshots
            const [invoiceRows, items] = await Promise.all([
              db
                .select()
                .from(schema.invoicesAndCreditNotes)
                .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
                .limit(1),
              db
                .select()
                .from(schema.orderItems)
                .where(eq(schema.orderItems.orderId, order.id)),
            ]);
            const invoice = invoiceRows[0] ?? null;

            if (invoice) {
              const htmlDoc = renderStatutoryInvoiceHtml(
                buildStatutoryInvoiceDataFromRecords({
                  order,
                  invoice,
                  items,
                  platformCompliance,
                  paymentSupport,
                }),
              );

              const htmlKey = invoice.pdfR2Key.replace(/\.pdf$/i, '.html');
              await putPrivateDocumentBuffer({
                r2Key: htmlKey,
                contentType: 'text/html; charset=utf-8',
                body: htmlDoc,
              });
            }

            await sendGuardedTransactionalEmail({
              to: order.customerEmail,
              subject: `Order Confirmed (${order.orderNumber}) — First Rain Farms`,
              html: renderOrderConfirmedEmail({
                orderNumber: order.orderNumber,
                customerName: order.customerName,
                invoiceNumber: invoice?.documentNumber ?? null,
                subtotalPaise: order.subtotalPaise,
                discountPaise: order.discountPaise,
                couponCode: order.couponCodeSnapshot,
                shippingFeePaise: order.shippingFeePaise,
                walletUsedPaise: order.walletUsedPaise,
                grandTotalPaise: order.grandTotalPaise,
                isExport: order.isExport,
                items: items.map((i) => ({
                  title: i.productTitleSnapshot,
                  variant: i.variantLabelSnapshot,
                  quantity: i.quantity,
                  lineTotalPaise: i.lineTotalPaise,
                })),
                trackUrl: `${appUrl}/track-order?order=${encodeURIComponent(order.orderNumber)}`,
                supportEmail: paymentSupport.support_email,
              }),
              templateKey: 'order_confirmed',
              referenceType: 'ORDER',
              referenceId: order.id,
            });
            break;
          }

          case 'order/refund_completed': {
            const [order] = await db
              .select()
              .from(schema.orders)
              .where(eq(schema.orders.id, ev.aggregateId))
              .limit(1);
            if (order) {
              const payload = ev.payloadJson as { credit_note?: string; total_refund_paise?: number };
              await sendGuardedTransactionalEmail({
                to: order.customerEmail,
                subject: `Refund Processed (${order.orderNumber}) — First Rain Farms`,
                html: renderRefundProcessedEmail({
                  orderNumber: order.orderNumber,
                  customerName: order.customerName,
                  refundAmountPaise: payload.total_refund_paise ?? 0,
                  creditNoteNumber: payload.credit_note ?? null,
                  trackUrl: `${appUrl}/track-order?order=${encodeURIComponent(order.orderNumber)}`,
                  supportEmail: paymentSupport.support_email,
                }),
                templateKey: 'order_refund_completed',
                referenceType: 'ORDER',
                referenceId: order.id,
              });
            }
            break;
          }

          case 'shipment/delivered': {
            const [order] = await db
              .select()
              .from(schema.orders)
              .where(eq(schema.orders.id, ev.aggregateId))
              .limit(1);
            if (order) {
              await sendGuardedTransactionalEmail({
                to: order.customerEmail,
                subject: `Delivered (${order.orderNumber}) — First Rain Farms`,
                html: renderOrderDeliveredEmail({
                  orderNumber: order.orderNumber,
                  customerName: order.customerName,
                  trackUrl: `${appUrl}/track-order?order=${encodeURIComponent(order.orderNumber)}`,
                  supportEmail: paymentSupport.support_email,
                }),
                templateKey: 'shipment_delivered',
                referenceType: 'ORDER',
                referenceId: order.id,
              });
            }
            break;
          }

          case 'order/amount_mismatch_alert':
          case 'order/late_payment_refund_required':
          case 'order/refund_failed_alert': {
            await sendGuardedTransactionalEmail({
              to: opsInbox,
              subject: `[URGENT PAYMENT EXCEPTION] ${ev.eventName} (${ev.aggregateId})`,
              html: renderOpsAlertEmail({
                eventName: ev.eventName,
                aggregateId: ev.aggregateId,
                payload: ev.payloadJson,
              }),
              templateKey: 'ops_payment_exception_alert',
              referenceType: 'ORDER',
              referenceId: ev.aggregateId,
            });
            break;
          }

          default: {
            // NEVER silently mark unhandled outbox events as DISPATCHED
            await db
              .update(schema.domainOutboxEvents)
              .set({
                status: 'FAILED',
                attempts: ev.attempts + 1,
                lastError: `UNHANDLED_OUTBOX_EVENT:${ev.eventName}`,
              })
              .where(eq(schema.domainOutboxEvents.id, ev.id));
            continue;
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
