import { and, asc, eq, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { Inngest } from 'inngest';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { renderStatutoryInvoiceHtml } from '@/lib/invoices/generator';
import { releaseHeldMtoReservations } from '@/lib/checkout/made-to-order';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import {
  getPaymentSupportSettings,
  getPlatformComplianceSettingsUncached,
} from '@/lib/settings/storefront-settings';
import { putPrivateDocumentBuffer } from '@/lib/storage/r2';
import { formatInrFromPaise } from '@/lib/tax/gst';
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
      await sendGuardedTransactionalEmail({
        to: support.support_email,
        subject: `[Action Required] First Rain Farms FSSAI License Expiring (${compliance.fssai_expires_at})`,
        html: `<p>First Rain Farms FSSAI license (<strong>${compliance.fssai_license_no}</strong>) is due to expire on <strong>${compliance.fssai_expires_at}</strong>. Please renew on FoSCoS and update the expiry date in <code>/admin/settings</code>.</p>`,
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
        html: `<p>The optional FSSAI license (${v.fssaiLicenseNo}) recorded for <strong>${v.businessName}</strong> (${v.village}) expires on <strong>${v.fssaiExpiresAt}</strong>.</p>`,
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
    const opsInbox = getEnv().RESEND_FROM_EMAIL ?? 'ops@firstrainfarms.com';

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

            // Generate immutable statutory GST / LUT Export Invoice from order_items snapshots
            const [invoice] = await db
              .select()
              .from(schema.invoicesAndCreditNotes)
              .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
              .limit(1);

            if (invoice) {
              const items = await db
                .select()
                .from(schema.orderItems)
                .where(eq(schema.orderItems.orderId, order.id));
              const addr = (order.shippingAddressJson ?? {}) as Record<string, string | undefined>;
              const customerAddress = [addr.line1, addr.line2, addr.city, addr.state, addr.pincode]
                .filter(Boolean)
                .join(', ');

              const htmlDoc = renderStatutoryInvoiceHtml({
                documentType: invoice.documentType as
                  | 'TAX_INVOICE'
                  | 'EXPORT_INVOICE'
                  | 'CREDIT_NOTE',
                documentNumber: invoice.documentNumber,
                issuedAtIso: invoice.issuedAt.toISOString(),
                orderNumber: order.orderNumber,
                customerName: order.customerName,
                customerAddress,
                destinationCountryCode: invoice.destinationCountryCode,
                placeOfSupplyState: invoice.placeOfSupplyState,
                placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
                iecCode: invoice.iecCode,
                lutNumber: invoice.lutNumber,
                items: items.map((i) => ({
                  title: i.productTitleSnapshot,
                  variant: i.variantLabelSnapshot,
                  sku: i.skuSnapshot,
                  batchCode: i.batchCodeSnapshot,
                  hsnCode: i.hsnCode,
                  quantity: i.quantity,
                  taxableValuePaise: i.taxableValuePaise,
                  gstRateBps: i.gstRateBps,
                  cgstPaise: i.cgstPaise,
                  sgstPaise: i.sgstPaise,
                  igstPaise: i.igstPaise,
                  lineTotalPaise: i.lineTotalPaise,
                })),
                taxableTotalPaise: invoice.taxableTotalPaise,
                cgstTotalPaise: invoice.cgstTotalPaise,
                sgstTotalPaise: invoice.sgstTotalPaise,
                igstTotalPaise: invoice.igstTotalPaise,
                grandTotalPaise: invoice.grandTotalPaise,
              });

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
              html: `<p>Namaste ${order.customerName},</p><p>Thank you for ordering from First Rain Farms! Your order <strong>${order.orderNumber}</strong> (${formatInrFromPaise(order.grandTotalPaise)}) is confirmed${invoice ? ` · Invoice <strong>${invoice.documentNumber}</strong>` : ''}.</p>`,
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
                html: `<p>Namaste ${order.customerName},</p><p>Your refund of <strong>${formatInrFromPaise(payload.total_refund_paise ?? 0)}</strong> for order <strong>${order.orderNumber}</strong> has been processed${payload.credit_note ? ` (Credit Note ${payload.credit_note})` : ''}.</p>`,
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
                html: `<p>Namaste ${order.customerName},</p><p>Your First Rain Farms order <strong>${order.orderNumber}</strong> has been delivered. Enjoy pure village harvests!</p>`,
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
              html: `<p>Event: <strong>${ev.eventName}</strong></p><pre>${JSON.stringify(ev.payloadJson, null, 2)}</pre>`,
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
