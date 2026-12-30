import { and, asc, desc, eq, inArray, isNull, lte } from 'drizzle-orm';
import { after } from 'next/server';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import type { Permission } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';
import {
  renderOpsAlertEmail,
  renderOrderCancelledEmail,
  renderOrderConfirmedEmail,
  renderOrderDeliveredEmail,
  renderOrderManagerUpdateEmail,
  renderOrderPlacedAwaitingPaymentEmail,
  renderOrderShippedEmail,
  renderRefundProcessedEmail,
  renderVendorOrderAlertEmail,
  type OrderManagerEventStage,
} from '@/lib/email/templates';
import { type AppEnv, getEnv } from '@/lib/env';
import {
  buildStatutoryInvoiceDataFromRecords,
  renderStatutoryInvoiceHtml,
} from '@/lib/invoices/generator';
import {
  getDefaultOpsInbox,
  sendGuardedTransactionalEmail,
  type TransactionalEmailResult,
} from '@/lib/notifications/mailer';
import {
  getOrderNotificationSettingsUncached,
  getPaymentSupportSettingsUncached,
  getPlatformComplianceSettingsUncached,
  type OrderNotificationSettings,
} from '@/lib/settings/storefront-settings';
import { putPrivateDocumentBuffer } from '@/lib/storage/r2';
import { formatInrFromPaise } from '@/lib/tax/gst';

export type OrderLifecycleEventName =
  | 'order/created'
  | 'order/manual_utr_submitted'
  | 'order/paid'
  | 'order/cancelled'
  | 'vendor_order/ready_to_ship'
  | 'shipment/dispatched'
  | 'shipment/delivered'
  | 'shipment/exception'
  | 'order/refund_completed';

/**
 * Least-privilege platform permission mapping for internal order manager email notifications.
 * Only active platform staff (`users.vendor_id IS NULL`) holding at least one of the listed
 * permissions for an event receive that lifecycle update.
 */
export const ORDER_MANAGER_EVENT_PERMISSIONS: Record<OrderLifecycleEventName, Permission[]> = {
  'order/created': ['payments:verify', 'orders:fulfill'],
  'order/manual_utr_submitted': ['payments:verify'],
  'order/paid': ['orders:fulfill', 'payments:verify'],
  'order/cancelled': ['payments:verify', 'orders:fulfill'],
  'vendor_order/ready_to_ship': ['orders:fulfill', 'shipping:manage'],
  'shipment/dispatched': ['orders:fulfill', 'shipping:manage'],
  'shipment/delivered': ['orders:fulfill', 'shipping:manage'],
  'shipment/exception': ['orders:fulfill', 'shipping:manage'],
  'order/refund_completed': ['payments:verify', 'orders:refund'],
};

const OUTBOX_LEASE_MS = 5 * 60 * 1000;
const OUTBOX_RETRY_DELAY_MS = 2 * 60 * 1000;

export function buildOrderTrackUrl(appUrl: string, orderNumber: string): string {
  return `${appUrl.replace(/\/$/, '')}/track?order_number=${encodeURIComponent(orderNumber)}`;
}

export function deduplicateDeliverableEmails(
  candidates: Array<string | null | undefined>,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of candidates) {
    if (!isDeliverableEmail(raw, false)) continue;
    const normalized = raw.trim().toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(raw.trim());
  }
  return result;
}

/**
 * Pure recipient resolver for internal order managers + configured ops/extra emails.
 */
export function buildOrderManagerRecipientList(input: {
  staffEmails: Array<string | null | undefined>;
  settings: OrderNotificationSettings;
  env: AppEnv;
}): string[] {
  const candidates: Array<string | null | undefined> = [];

  if (input.settings.notify_order_managers) {
    candidates.push(...input.staffEmails);
  }
  candidates.push(...input.settings.extra_manager_emails);
  if (input.env.OPS_ALERT_EMAIL) {
    candidates.push(input.env.OPS_ALERT_EMAIL);
  }

  const resolved = deduplicateDeliverableEmails(candidates);
  if (resolved.length === 0 && input.settings.notify_order_managers) {
    return deduplicateDeliverableEmails([getDefaultOpsInbox(input.env)]);
  }
  return resolved;
}

/**
 * Fetches active platform staff emails (`users.vendor_id IS NULL`, non-synthetic) holding
 * any of the requested RBAC permissions. Vendors are strictly excluded.
 */
export async function queryPlatformStaffEmailsByPermissions(
  permissions: Permission[],
): Promise<string[]> {
  if (permissions.length === 0) return [];
  const db = getDb();
  const rows = await db
    .selectDistinct({
      email: schema.users.email,
      emailIsSynthetic: schema.users.emailIsSynthetic,
    })
    .from(schema.users)
    .innerJoin(schema.permissionUser, eq(schema.permissionUser.userId, schema.users.id))
    .where(
      and(
        isNull(schema.users.vendorId),
        eq(schema.users.status, 'ACTIVE'),
        eq(schema.users.emailIsSynthetic, false),
        inArray(schema.permissionUser.permission, permissions),
      ),
    );

  return deduplicateDeliverableEmails(
    rows.filter((r) => !r.emailIsSynthetic).map((r) => r.email),
  );
}

export async function resolveOrderManagerEmailsForEvent(
  eventName: OrderLifecycleEventName,
  settings: OrderNotificationSettings,
  env: AppEnv,
): Promise<string[]> {
  const staffEmails = settings.notify_order_managers
    ? await queryPlatformStaffEmailsByPermissions(ORDER_MANAGER_EVENT_PERMISSIONS[eventName])
    : [];
  return buildOrderManagerRecipientList({ staffEmails, settings, env });
}

export interface OrderManagerRecipientPreview {
  newOrderAndPayments: string[];
  utrVerification: string[];
  shippingAndDelivery: string[];
  refunds: string[];
}

/**
 * Returns a live preview of resolved manager emails per lifecycle group for `/admin/settings`.
 */
export async function getResolvedOrderManagerPreview(
  settings: OrderNotificationSettings,
): Promise<OrderManagerRecipientPreview> {
  const env = getEnv();
  const [newOrderAndPayments, utrVerification, shippingAndDelivery, refunds] = await Promise.all([
    resolveOrderManagerEmailsForEvent('order/paid', settings, env),
    resolveOrderManagerEmailsForEvent('order/manual_utr_submitted', settings, env),
    resolveOrderManagerEmailsForEvent('shipment/dispatched', settings, env),
    resolveOrderManagerEmailsForEvent('order/refund_completed', settings, env),
  ]);
  return {
    newOrderAndPayments,
    utrVerification,
    shippingAndDelivery,
    refunds,
  };
}

async function resolveVendorRecipientEmails(
  vendorId: string,
  vendorContactEmail: string | null | undefined,
): Promise<string[]> {
  const db = getDb();
  const vendorUsers = await db
    .select({
      email: schema.users.email,
      emailIsSynthetic: schema.users.emailIsSynthetic,
    })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.vendorId, vendorId),
        eq(schema.users.status, 'ACTIVE'),
        eq(schema.users.emailIsSynthetic, false),
      ),
    );

  return deduplicateDeliverableEmails([
    vendorContactEmail,
    ...vendorUsers.filter((u) => !u.emailIsSynthetic).map((u) => u.email),
  ]);
}

async function sendToRecipientGroup(input: {
  recipients: string[];
  subject: string;
  html: string;
  templateKey: string;
  referenceType?: string;
  referenceId?: string;
  replyTo?: string | null;
}): Promise<TransactionalEmailResult> {
  const clean = deduplicateDeliverableEmails(input.recipients);
  if (clean.length === 0) return { sent: false, skipped: 'NO_RECIPIENTS' };
  const [primary, ...cc] = clean;
  return sendGuardedTransactionalEmail({
    to: primary,
    cc: cc.length > 0 ? cc : undefined,
    subject: input.subject,
    html: input.html,
    templateKey: input.templateKey,
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    replyTo: input.replyTo,
  });
}

/**
 * Tracks per-target completion within a single outbox event so transient provider
 * failures trigger outbox retries WITHOUT re-sending emails that already succeeded.
 */
class EventDeliveryTracker {
  private readonly sentKeys: Set<string>;
  private readonly failures: string[] = [];

  constructor(existingPayload: Record<string, unknown>) {
    const raw = existingPayload._sent_keys;
    this.sentKeys = new Set(
      Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : [],
    );
  }

  has(key: string): boolean {
    return this.sentKeys.has(key);
  }

  markDone(key: string): void {
    this.sentKeys.add(key);
  }

  async runEmailStep(
    key: string,
    fn: () => Promise<TransactionalEmailResult>,
  ): Promise<void> {
    if (this.sentKeys.has(key)) return;
    const res = await fn();
    // Treat sent OR intentionally skipped (synthetic/no recipients/unconfigured dev) as completed.
    // Real provider errors return { sent: false, provider: 'microsoft' | 'resend' } with no `skipped`.
    if (res.sent || res.skipped) {
      this.sentKeys.add(key);
    } else {
      this.failures.push(`${key}:${res.provider ?? 'email'}_failed`);
    }
  }

  toArray(): string[] {
    return Array.from(this.sentKeys);
  }

  getFailureSummary(): string | null {
    return this.failures.length > 0 ? `EMAIL_DELIVERY_FAILED:${this.failures.join(',')}` : null;
  }
}

function formatDestinationSummary(order: typeof schema.orders.$inferSelect): string {
  const addr = (order.shippingAddressJson ?? {}) as {
    city?: string;
    state?: string;
    pincode?: string;
    postal_code?: string;
  };
  const parts = [
    addr.city?.trim(),
    addr.state?.trim(),
    addr.pincode?.trim() || addr.postal_code?.trim(),
    order.destinationCountryCode,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : order.destinationCountryCode;
}

function getOrderManagerSubject(stage: OrderManagerEventStage, orderNumber: string): string {
  switch (stage) {
    case 'NEW_ORDER_PENDING_UPI':
      return `[New Order · UPI Pending] ${orderNumber} — First Rain Farms`;
    case 'MANUAL_UTR_SUBMITTED':
      return `[Verify UPI UTR] ${orderNumber} — First Rain Farms`;
    case 'PAYMENT_CONFIRMED':
      return `[Order Paid · Ready to Pack] ${orderNumber} — First Rain Farms`;
    case 'VENDOR_READY_TO_SHIP':
      return `[Vendor Ready to Ship] ${orderNumber} — First Rain Farms`;
    case 'ORDER_SHIPPED':
      return `[Order Shipped] ${orderNumber} — First Rain Farms`;
    case 'ORDER_DELIVERED':
      return `[Order Delivered] ${orderNumber} — First Rain Farms`;
    case 'SHIPMENT_EXCEPTION':
      return `[URGENT · NDR/RTO Exception] ${orderNumber} — First Rain Farms`;
    case 'ORDER_CANCELLED':
      return `[Order Cancelled / Expired] ${orderNumber} — First Rain Farms`;
    case 'ORDER_REFUNDED':
      return `[Refund Processed] ${orderNumber} — First Rain Farms`;
  }
}

async function notifyOrderManagers(input: {
  tracker: EventDeliveryTracker;
  eventName: OrderLifecycleEventName;
  stage: OrderManagerEventStage;
  order: typeof schema.orders.$inferSelect;
  items: Array<typeof schema.orderItems.$inferSelect>;
  appUrl: string;
  settings: OrderNotificationSettings;
  env: AppEnv;
  paymentRef?: string | null;
  invoiceNumber?: string | null;
  creditNoteNumber?: string | null;
  refundAmountPaise?: number;
  courierName?: string | null;
  awbCode?: string | null;
  trackingUrl?: string | null;
  alertNote?: string | null;
}) {
  await input.tracker.runEmailStep('managers', async () => {
    const recipients = await resolveOrderManagerEmailsForEvent(
      input.eventName,
      input.settings,
      input.env,
    );
    if (recipients.length === 0) return { sent: false, skipped: 'NO_RECIPIENTS' };

    const vendorNames = Array.from(
      new Set(input.items.map((i) => i.vendorNameSnapshot).filter(Boolean)),
    );
    const deliverableCustomerEmail = isDeliverableEmail(input.order.customerEmail, false)
      ? input.order.customerEmail
      : null;

    return sendToRecipientGroup({
      recipients,
      subject: getOrderManagerSubject(input.stage, input.order.orderNumber),
      html: renderOrderManagerUpdateEmail({
        stage: input.stage,
        orderNumber: input.order.orderNumber,
        customerName: input.order.customerName,
        customerPhone: input.order.customerPhoneE164,
        customerEmail: deliverableCustomerEmail,
        destinationSummary: formatDestinationSummary(input.order),
        grandTotalPaise: input.order.grandTotalPaise,
        amountDuePaise: input.order.amountDuePaise,
        paymentStatus: input.order.paymentStatus,
        fulfillmentStatus: input.order.fulfillmentStatus,
        paymentMethod: input.order.paymentMethod,
        paymentRef: input.paymentRef ?? input.order.razorpayPaymentId ?? null,
        invoiceNumber: input.invoiceNumber ?? null,
        creditNoteNumber: input.creditNoteNumber ?? null,
        refundAmountPaise: input.refundAmountPaise,
        courierName: input.courierName ?? null,
        awbCode: input.awbCode ?? null,
        trackingUrl: input.trackingUrl ?? null,
        alertNote: input.alertNote ?? null,
        isExport: input.order.isExport,
        hasMadeToOrder: input.items.some((i) => i.isMadeToOrder),
        vendorSummary: vendorNames.length > 0 ? vendorNames.join(', ') : null,
        items: input.items.map((i) => ({
          title: i.productTitleSnapshot,
          variant: i.variantLabelSnapshot,
          quantity: i.quantity,
          lineTotalPaise: i.lineTotalPaise,
          vendorName: i.vendorNameSnapshot,
          batchCode: i.batchCodeSnapshot,
        })),
        adminOrderUrl: `${input.appUrl}/admin/orders/${input.order.id}`,
      }),
      templateKey: `manager_${input.stage.toLowerCase()}`,
      referenceType: 'ORDER',
      referenceId: input.order.id,
      replyTo: deliverableCustomerEmail,
    });
  });
}

async function notifyScopedVendorsForOrder(input: {
  tracker: EventDeliveryTracker;
  stage: 'PAID_READY_TO_PREPARE' | 'DELIVERED';
  order: typeof schema.orders.$inferSelect;
  items: Array<typeof schema.orderItems.$inferSelect>;
  appUrl: string;
  supportEmail: string;
  onlyVendorOrderId?: string | null;
  onlyVendorOrderIds?: string[] | null;
}) {
  const db = getDb();
  const explicitIds = Array.from(
    new Set(
      [
        ...(input.onlyVendorOrderIds ?? []),
        ...(input.onlyVendorOrderId ? [input.onlyVendorOrderId] : []),
      ].filter((id): id is string => Boolean(id)),
    ),
  );
  const vendorOrderRows = await db
    .select({
      vendorOrder: schema.vendorOrders,
      vendor: {
        id: schema.vendors.id,
        businessName: schema.vendors.businessName,
        contactEmail: schema.vendors.contactEmail,
      },
    })
    .from(schema.vendorOrders)
    .innerJoin(schema.vendors, eq(schema.vendorOrders.vendorId, schema.vendors.id))
    .where(
      explicitIds.length > 0
        ? and(
            eq(schema.vendorOrders.orderId, input.order.id),
            inArray(schema.vendorOrders.id, explicitIds),
          )
        : eq(schema.vendorOrders.orderId, input.order.id),
    );

  for (const row of vendorOrderRows) {
    // Strict vendor isolation: include ONLY items belonging to this vendor_order
    const scopedItems = input.items.filter((i) => i.vendorOrderId === row.vendorOrder.id);
    if (scopedItems.length === 0) continue;

    await input.tracker.runEmailStep(`vendor:${row.vendorOrder.id}`, async () => {
      const recipients = await resolveVendorRecipientEmails(
        row.vendor.id,
        row.vendor.contactEmail,
      );
      if (recipients.length === 0) return { sent: false, skipped: 'NO_RECIPIENTS' };

      const isDelivered = input.stage === 'DELIVERED';
      return sendToRecipientGroup({
        recipients,
        subject: isDelivered
          ? `[Delivered] Sub-Order ${row.vendorOrder.subOrderNumber} — First Rain Farms`
          : `[New Paid Order] Sub-Order ${row.vendorOrder.subOrderNumber} — First Rain Farms`,
        html: renderVendorOrderAlertEmail({
          stage: input.stage,
          vendorBusinessName: row.vendor.businessName,
          subOrderNumber: row.vendorOrder.subOrderNumber,
          orderNumber: input.order.orderNumber,
          fulfillmentMode: row.vendorOrder.fulfillmentMode,
          isExport: input.order.isExport,
          items: scopedItems.map((i) => ({
            title: i.productTitleSnapshot,
            variant: i.variantLabelSnapshot,
            quantity: i.quantity,
            batchCode: i.batchCodeSnapshot,
            isMadeToOrder: i.isMadeToOrder,
            dispatchBy: i.madeToOrderDispatchBySnapshot,
          })),
          vendorOrderUrl: `${input.appUrl}/vendor/orders/${row.vendorOrder.id}`,
          supportEmail: input.supportEmail,
        }),
        templateKey: isDelivered ? 'vendor_order_delivered' : 'vendor_order_paid',
        referenceType: 'VENDOR_ORDER',
        referenceId: row.vendorOrder.id,
        replyTo: input.supportEmail,
      });
    });
  }
}

async function claimPendingOutboxEvents(options?: {
  eventIds?: string[];
  limit?: number;
}): Promise<Array<typeof schema.domainOutboxEvents.$inferSelect>> {
  const db = getDb();
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + OUTBOX_LEASE_MS);
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
  const eventIds = options?.eventIds?.filter(Boolean);

  return db.transaction(async (tx) => {
    const conditions = [
      eq(schema.domainOutboxEvents.status, 'PENDING'),
      lte(schema.domainOutboxEvents.availableAt, now),
    ];
    if (eventIds && eventIds.length > 0) {
      conditions.push(inArray(schema.domainOutboxEvents.id, eventIds));
    }

    const claimed = await tx
      .select()
      .from(schema.domainOutboxEvents)
      .where(and(...conditions))
      .orderBy(asc(schema.domainOutboxEvents.createdAt))
      .limit(limit)
      .for('update', { skipLocked: true });

    if (claimed.length === 0) return [];

    // Lease the claimed rows for 5 minutes so concurrent flushers/crons never double-send
    await tx
      .update(schema.domainOutboxEvents)
      .set({ availableAt: leaseUntil })
      .where(
        inArray(
          schema.domainOutboxEvents.id,
          claimed.map((e) => e.id),
        ),
      );

    return claimed;
  });
}

/**
 * Claims and processes pending `domain_outbox_events` rows reliably without holding a DB
 * transaction open across external HTTP calls (R2 / Microsoft Graph / Resend).
 */
export async function dispatchPendingOutboxEvents(options?: {
  eventIds?: string[];
  limit?: number;
}): Promise<{ dispatched: number; claimed: number }> {
  const claimed = await claimPendingOutboxEvents(options);
  if (claimed.length === 0) {
    return { dispatched: 0, claimed: 0 };
  }

  const db = getDb();
  const env = getEnv();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  const opsInbox = getDefaultOpsInbox(env);
  const [platformCompliance, paymentSupport, notificationSettings] = await Promise.all([
    getPlatformComplianceSettingsUncached(),
    getPaymentSupportSettingsUncached(),
    getOrderNotificationSettingsUncached(),
  ]);

  let dispatched = 0;

  for (const ev of claimed) {
    const basePayload =
      ev.payloadJson && typeof ev.payloadJson === 'object' ? ev.payloadJson : {};
    const tracker = new EventDeliveryTracker(basePayload);

    try {
      switch (ev.eventName) {
        case 'order/created': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          // Stale-event guard: if order is already PAID / CANCELLED / EXPIRED, skip awaiting-UPI alerts
          if (order.paymentStatus !== 'PENDING' || order.fulfillmentStatus === 'CANCELLED') {
            break;
          }

          const items = await db
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, order.id));

          if (notificationSettings.notify_customer_on_manual_order && order.amountDuePaise > 0) {
            await tracker.runEmailStep('customer', () =>
              sendGuardedTransactionalEmail({
                to: order.customerEmail,
                subject: `Order Received — Awaiting UPI Payment (${order.orderNumber}) — First Rain Farms`,
                html: renderOrderPlacedAwaitingPaymentEmail({
                  orderNumber: order.orderNumber,
                  customerName: order.customerName,
                  amountDuePaise: order.amountDuePaise,
                  grandTotalPaise: order.grandTotalPaise,
                  upiId: paymentSupport.upi_id,
                  upiPayeeName: paymentSupport.upi_payee_name,
                  paymentNote: paymentSupport.payment_note,
                  items: items.map((i) => ({
                    title: i.productTitleSnapshot,
                    variant: i.variantLabelSnapshot,
                    quantity: i.quantity,
                    lineTotalPaise: i.lineTotalPaise,
                  })),
                  orderUrl: `${appUrl}/order-success/${order.id}`,
                  trackUrl: buildOrderTrackUrl(appUrl, order.orderNumber),
                  supportEmail: paymentSupport.support_email,
                }),
                templateKey: 'order_placed_awaiting_payment',
                referenceType: 'ORDER',
                referenceId: order.id,
                replyTo: paymentSupport.support_email,
              }),
            );
          }

          await notifyOrderManagers({
            tracker,
            eventName: 'order/created',
            stage: 'NEW_ORDER_PENDING_UPI',
            order,
            items,
            appUrl,
            settings: notificationSettings,
            env,
          });
          break;
        }

        case 'order/manual_utr_submitted': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          // Stale-event guard: skip alert if order is no longer pending, or if customer clicked
          // "Reset to Pay" before the outbox event was dispatched.
          if (order.paymentStatus !== 'PENDING' || order.fulfillmentStatus === 'CANCELLED') {
            break;
          }
          const orderAttr = (order.attributionJson ?? {}) as Record<string, unknown>;
          const payload = basePayload as { utr_reference?: string; marked_paid?: boolean };
          if (
            payload.marked_paid === true &&
            orderAttr.manual_payment_marked_paid !== true &&
            !(
              typeof orderAttr.manual_utr_submitted === 'string' &&
              orderAttr.manual_utr_submitted.length > 0
            )
          ) {
            break;
          }

          const items = await db
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, order.id));

          await notifyOrderManagers({
            tracker,
            eventName: 'order/manual_utr_submitted',
            stage: 'MANUAL_UTR_SUBMITTED',
            order,
            items,
            appUrl,
            settings: notificationSettings,
            env,
            paymentRef: payload.utr_reference ?? null,
          });
          break;
        }

        case 'order/paid': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          const [invoiceRows, items] = await Promise.all([
            db
              .select()
              .from(schema.invoicesAndCreditNotes)
              .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
              .limit(1),
            db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
          ]);
          const invoice = invoiceRows[0] ?? null;

          if (invoice && !tracker.has('invoice_r2')) {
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
            tracker.markDone('invoice_r2');
          }

          await tracker.runEmailStep('customer', () =>
            sendGuardedTransactionalEmail({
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
                trackUrl: buildOrderTrackUrl(appUrl, order.orderNumber),
                supportEmail: paymentSupport.support_email,
              }),
              templateKey: 'order_confirmed',
              referenceType: 'ORDER',
              referenceId: order.id,
              replyTo: paymentSupport.support_email,
            }),
          );

          const payload = basePayload as { utr_reference?: string };
          await notifyOrderManagers({
            tracker,
            eventName: 'order/paid',
            stage: 'PAYMENT_CONFIRMED',
            order,
            items,
            appUrl,
            settings: notificationSettings,
            env,
            paymentRef: payload.utr_reference ?? order.razorpayPaymentId ?? null,
            invoiceNumber: invoice?.documentNumber ?? null,
          });

          if (notificationSettings.notify_vendors) {
            await notifyScopedVendorsForOrder({
              tracker,
              stage: 'PAID_READY_TO_PREPARE',
              order,
              items,
              appUrl,
              supportEmail: paymentSupport.support_email,
            });
          }
          break;
        }

        case 'order/cancelled': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          const items = await db
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, order.id));
          const payload = basePayload as {
            reason?: string;
            expired_automatically?: boolean;
            submitted_utr?: string | null;
            marked_paid?: boolean;
          };
          const reason =
            payload.reason?.trim() ||
            (payload.expired_automatically
              ? 'Payment reservation window expired'
              : 'Cancelled by store team');

          await tracker.runEmailStep('customer', () =>
            sendGuardedTransactionalEmail({
              to: order.customerEmail,
              subject: `Order Cancelled (${order.orderNumber}) — First Rain Farms`,
              html: renderOrderCancelledEmail({
                orderNumber: order.orderNumber,
                customerName: order.customerName,
                reason,
                walletReversedPaise: order.walletUsedPaise,
                shopUrl: `${appUrl}/shop`,
                supportEmail: paymentSupport.support_email,
              }),
              templateKey: 'order_cancelled',
              referenceType: 'ORDER',
              referenceId: order.id,
              replyTo: paymentSupport.support_email,
            }),
          );

          const orderAttr = (order.attributionJson ?? {}) as {
            manual_utr_submitted?: string;
            manual_payment_marked_paid?: boolean;
          };
          const submittedUtr = payload.submitted_utr ?? (orderAttr.manual_utr_submitted ?? null);
          const customerMarkedPaid = Boolean(
            payload.marked_paid === true || orderAttr.manual_payment_marked_paid === true,
          );

          await notifyOrderManagers({
            tracker,
            eventName: 'order/cancelled',
            stage: 'ORDER_CANCELLED',
            order,
            items,
            appUrl,
            settings: notificationSettings,
            env,
            paymentRef: submittedUtr,
            alertNote: submittedUtr
              ? `Customer had submitted UPI UTR ${submittedUtr} before cancellation/expiry. Verify bank statement before closing — confirm payment or refund if funds arrived. Reason: ${reason}`
              : customerMarkedPaid
                ? `URGENT: Customer had clicked "I Have Paid" (UPI) before this order expired/cancelled. Verify your UPI/bank app for ${formatInrFromPaise(order.amountDuePaise)} before closing — recover & confirm payment or refund if funds arrived. Reason: ${reason}`
                : `Cancellation reason: ${reason}`,
          });
          break;
        }

        case 'vendor_order/ready_to_ship': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          const payload = basePayload as {
            vendor_order_id?: string;
            sub_order_number?: string;
            vendor_name?: string;
          };
          const allItems = await db
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, order.id));
          const relevantItems = payload.vendor_order_id
            ? allItems.filter((i) => i.vendorOrderId === payload.vendor_order_id)
            : allItems;

          await notifyOrderManagers({
            tracker,
            eventName: 'vendor_order/ready_to_ship',
            stage: 'VENDOR_READY_TO_SHIP',
            order,
            items: relevantItems.length > 0 ? relevantItems : allItems,
            appUrl,
            settings: notificationSettings,
            env,
            alertNote: `${payload.vendor_name ?? 'Village producer'} marked ${payload.sub_order_number ?? order.orderNumber} as READY TO SHIP.`,
          });
          break;
        }

        case 'shipment/dispatched': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          const payload = basePayload as {
            shipment_id?: string;
            vendor_order_id?: string | null;
            vendor_order_ids?: string[];
            courier_name?: string;
            awb_code?: string;
            awb?: string;
            tracking_url?: string | null;
            dispatch_type?: 'COURIER' | 'LOCAL_RIDER' | 'SHIPROCKET';
            delivery_note?: string | null;
            is_partial?: boolean;
          };

          const [allItems, shipmentRows] = await Promise.all([
            db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
            payload.shipment_id
              ? db
                  .select()
                  .from(schema.shipments)
                  .where(eq(schema.shipments.id, payload.shipment_id))
                  .limit(1)
              : db
                  .select()
                  .from(schema.shipments)
                  .where(eq(schema.shipments.orderId, order.id))
                  .orderBy(desc(schema.shipments.createdAt))
                  .limit(1),
          ]);
          const matchedShipment = shipmentRows[0] ?? null;
          const scopedVoIdSet = new Set(
            [
              ...(Array.isArray(payload.vendor_order_ids) ? payload.vendor_order_ids : []),
              ...(payload.vendor_order_id
                ? [payload.vendor_order_id]
                : matchedShipment?.vendorOrderId
                  ? [matchedShipment.vendorOrderId]
                  : []),
            ].filter(Boolean),
          );
          const distinctVendorOrders = new Set(allItems.map((i) => i.vendorOrderId));
          const isPartialShipment =
            payload.is_partial ??
            Boolean(scopedVoIdSet.size > 0 && scopedVoIdSet.size < distinctVendorOrders.size);
          const shippedItems =
            scopedVoIdSet.size > 0
              ? allItems.filter((i) => scopedVoIdSet.has(i.vendorOrderId))
              : allItems;

          const courierName =
            payload.courier_name || matchedShipment?.courierName || 'First Rain Farms Dispatch';
          const awbCode =
            payload.awb_code || payload.awb || matchedShipment?.awbCode || order.orderNumber;
          const trackingUrl = payload.tracking_url ?? matchedShipment?.trackingUrl ?? null;
          const dispatchType =
            payload.dispatch_type ??
            (matchedShipment?.provider === 'LOCAL_RIDER'
              ? 'LOCAL_RIDER'
              : matchedShipment?.provider === 'SHIPROCKET'
                ? 'SHIPROCKET'
                : 'COURIER');

          await tracker.runEmailStep('customer', () =>
            sendGuardedTransactionalEmail({
              to: order.customerEmail,
              subject:
                dispatchType === 'LOCAL_RIDER'
                  ? `Out for Local Delivery (${order.orderNumber}) — First Rain Farms`
                  : isPartialShipment
                    ? `Part of Your Order Shipped (${order.orderNumber}) — First Rain Farms`
                    : `Order Shipped (${order.orderNumber}) — First Rain Farms`,
              html: renderOrderShippedEmail({
                orderNumber: order.orderNumber,
                customerName: order.customerName,
                courierName,
                awbCode,
                trackingUrl,
                dispatchType,
                deliveryNote: payload.delivery_note ?? null,
                isPartialShipment,
                items: (shippedItems.length > 0 ? shippedItems : allItems).map((i) => ({
                  title: i.productTitleSnapshot,
                  variant: i.variantLabelSnapshot,
                  quantity: i.quantity,
                })),
                trackUrl: buildOrderTrackUrl(appUrl, order.orderNumber),
                supportEmail: paymentSupport.support_email,
              }),
              templateKey: 'shipment_dispatched',
              referenceType: 'ORDER',
              referenceId: order.id,
              replyTo: paymentSupport.support_email,
            }),
          );

          await notifyOrderManagers({
            tracker,
            eventName: 'shipment/dispatched',
            stage: 'ORDER_SHIPPED',
            order,
            items: shippedItems.length > 0 ? shippedItems : allItems,
            appUrl,
            settings: notificationSettings,
            env,
            courierName,
            awbCode,
            trackingUrl,
            alertNote: isPartialShipment
              ? 'Partial multi-vendor shipment dispatched; other vendor sub-orders may still be awaiting dispatch.'
              : null,
          });
          break;
        }

        case 'shipment/delivered': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (order) {
            const payload = basePayload as {
              awb?: string;
              shipment_id?: string;
              vendor_order_id?: string | null;
              vendor_order_ids?: string[];
              all_delivered?: boolean;
            };
            const [allItems, shipmentRows] = await Promise.all([
              db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
              payload.shipment_id
                ? db
                    .select()
                    .from(schema.shipments)
                    .where(eq(schema.shipments.id, payload.shipment_id))
                    .limit(1)
                : db
                    .select()
                    .from(schema.shipments)
                    .where(eq(schema.shipments.orderId, order.id))
                    .orderBy(desc(schema.shipments.createdAt))
                    .limit(1),
            ]);
            const matchedShipment = shipmentRows[0] ?? null;
            const deliveredVoIdList = Array.from(
              new Set(
                [
                  ...(Array.isArray(payload.vendor_order_ids) ? payload.vendor_order_ids : []),
                  ...(payload.vendor_order_id ? [payload.vendor_order_id] : []),
                ].filter(Boolean),
              ),
            );
            const deliveredVoIdSet = new Set(deliveredVoIdList);
            const isPartialDelivery = payload.all_delivered === false;
            const deliveredItems =
              isPartialDelivery && deliveredVoIdSet.size > 0
                ? allItems.filter((i) => deliveredVoIdSet.has(i.vendorOrderId))
                : allItems;

            await tracker.runEmailStep('customer', () =>
              sendGuardedTransactionalEmail({
                to: order.customerEmail,
                subject: isPartialDelivery
                  ? `Part of Your Order Delivered (${order.orderNumber}) — First Rain Farms`
                  : `Delivered (${order.orderNumber}) — First Rain Farms`,
                html: renderOrderDeliveredEmail({
                  orderNumber: order.orderNumber,
                  customerName: order.customerName,
                  trackUrl: buildOrderTrackUrl(appUrl, order.orderNumber),
                  supportEmail: paymentSupport.support_email,
                  isPartialDelivery,
                  deliveredItems: isPartialDelivery
                    ? deliveredItems.map((i) => ({
                        title: i.productTitleSnapshot,
                        variant: i.variantLabelSnapshot,
                        quantity: i.quantity,
                      }))
                    : undefined,
                }),
                templateKey: 'shipment_delivered',
                referenceType: 'ORDER',
                referenceId: order.id,
                replyTo: paymentSupport.support_email,
              }),
            );

            await notifyOrderManagers({
              tracker,
              eventName: 'shipment/delivered',
              stage: 'ORDER_DELIVERED',
              order,
              items: deliveredItems.length > 0 ? deliveredItems : allItems,
              appUrl,
              settings: notificationSettings,
              env,
              courierName: matchedShipment?.courierName ?? null,
              awbCode: payload.awb ?? matchedShipment?.awbCode ?? null,
              trackingUrl: matchedShipment?.trackingUrl ?? null,
              alertNote: isPartialDelivery
                ? 'Partial delivery confirmed for one vendor sub-order; remaining items are still in progress.'
                : null,
            });

            if (notificationSettings.notify_vendors) {
              await notifyScopedVendorsForOrder({
                tracker,
                stage: 'DELIVERED',
                order,
                items: allItems,
                appUrl,
                supportEmail: paymentSupport.support_email,
                onlyVendorOrderId: payload.vendor_order_id ?? null,
                onlyVendorOrderIds: deliveredVoIdList.length > 0 ? deliveredVoIdList : null,
              });
            }
          }
          break;
        }

        case 'shipment/exception': {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, ev.aggregateId))
            .limit(1);
          if (!order) throw new Error(`ORDER_NOT_FOUND:${ev.aggregateId}`);

          const items = await db
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, order.id));
          const payload = basePayload as {
            status?: string;
            awb?: string;
            courier_name?: string;
            location?: string | null;
            is_international?: boolean;
          };
          const statusLabel = payload.status ?? 'NDR';
          const guidance =
            statusLabel === 'RTO_DELIVERED'
              ? 'RTO delivered back to origin. NEVER auto-restock returned food packages (inspect/write-off only).'
              : payload.is_international
                ? 'International parcel exception: coordinate courier re-attempt; abandon unresolvable international NDR (never air-RTO).'
                : 'Perishable/glass-jar delivery attempt failed (NDR/RTO). Contact customer & courier urgently to reschedule delivery.';

          await notifyOrderManagers({
            tracker,
            eventName: 'shipment/exception',
            stage: 'SHIPMENT_EXCEPTION',
            order,
            items,
            appUrl,
            settings: notificationSettings,
            env,
            courierName: payload.courier_name ?? null,
            awbCode: payload.awb ?? null,
            alertNote: `${statusLabel}${payload.location ? ` at ${payload.location}` : ''} — ${guidance}`,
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
            const items = await db
              .select()
              .from(schema.orderItems)
              .where(eq(schema.orderItems.orderId, order.id));
            const payload = basePayload as {
              credit_note?: string;
              total_refund_paise?: number;
            };

            await tracker.runEmailStep('customer', () =>
              sendGuardedTransactionalEmail({
                to: order.customerEmail,
                subject: `Refund Processed (${order.orderNumber}) — First Rain Farms`,
                html: renderRefundProcessedEmail({
                  orderNumber: order.orderNumber,
                  customerName: order.customerName,
                  refundAmountPaise: payload.total_refund_paise ?? 0,
                  creditNoteNumber: payload.credit_note ?? null,
                  trackUrl: buildOrderTrackUrl(appUrl, order.orderNumber),
                  supportEmail: paymentSupport.support_email,
                }),
                templateKey: 'order_refund_completed',
                referenceType: 'ORDER',
                referenceId: order.id,
                replyTo: paymentSupport.support_email,
              }),
            );

            await notifyOrderManagers({
              tracker,
              eventName: 'order/refund_completed',
              stage: 'ORDER_REFUNDED',
              order,
              items,
              appUrl,
              settings: notificationSettings,
              env,
              creditNoteNumber: payload.credit_note ?? null,
              refundAmountPaise: payload.total_refund_paise ?? 0,
            });
          }
          break;
        }

        case 'order/amount_mismatch_alert':
        case 'order/late_payment_refund_required':
        case 'order/refund_failed_alert':
        case 'order/payment_dispute_alert': {
          const financeEmails = notificationSettings.notify_order_managers
            ? await queryPlatformStaffEmailsByPermissions(['payments:verify', 'orders:refund'])
            : [];
          const alertRecipients = deduplicateDeliverableEmails([
            opsInbox,
            ...notificationSettings.extra_manager_emails,
            ...financeEmails,
          ]);
          await tracker.runEmailStep('ops_alert', () =>
            sendToRecipientGroup({
              recipients: alertRecipients,
              subject: `[URGENT PAYMENT EXCEPTION] ${ev.eventName} (${ev.aggregateId})`,
              html: renderOpsAlertEmail({
                eventName: ev.eventName,
                aggregateId: ev.aggregateId,
                payload: basePayload,
              }),
              templateKey: 'ops_payment_exception_alert',
              referenceType: 'ORDER',
              referenceId: ev.aggregateId,
            }),
          );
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

      const failureSummary = tracker.getFailureSummary();
      if (failureSummary) {
        throw new Error(failureSummary);
      }

      await db
        .update(schema.domainOutboxEvents)
        .set({
          status: 'DISPATCHED',
          processedAt: new Date(),
          attempts: ev.attempts + 1,
          lastError: null,
          payloadJson: {
            ...basePayload,
            _sent_keys: tracker.toArray(),
          },
        })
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
          availableAt: new Date(Date.now() + OUTBOX_RETRY_DELAY_MS),
          payloadJson: {
            ...basePayload,
            _sent_keys: tracker.toArray(),
          },
        })
        .where(eq(schema.domainOutboxEvents.id, ev.id));
    }
  }

  return { dispatched, claimed: claimed.length };
}

/**
 * Schedules a best-effort immediate outbox flush via Next.js `after()` so notifications
 * are delivered in seconds without blocking the HTTP response. If the request stops early
 * or runs outside a Next.js request context (e.g. unit tests), the durable outbox row is
 * still picked up by the 2-minute `dispatchOutboxCron` Inngest job.
 */
export function scheduleOutboxFlush(eventIds?: string[]): void {
  const cleanIds = eventIds?.filter(Boolean);
  try {
    after(async () => {
      try {
        await dispatchPendingOutboxEvents(
          cleanIds && cleanIds.length > 0 ? { eventIds: cleanIds } : { limit: 10 },
        );
      } catch (err) {
        console.error('[outbox] background flush failed (will retry via cron):', err);
      }
    });
  } catch {
    // Running outside a Next.js request context (e.g. scripts/tests) — cron handles delivery.
  }
}
