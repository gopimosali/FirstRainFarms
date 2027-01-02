import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { AccountOverviewContent } from '@/components/store/account-overview-content';
import { formatOrderItemsSummary } from '@/lib/account/dashboard-formatters';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getPendingInvitationBannerState } from '@/lib/auth/invitations';
import { buildOrderShareContext } from '@/lib/brand/harvest-share';
import { getDb, schema } from '@/lib/db';
import { getCustomerAccountReviewsData } from '@/lib/reviews/queries';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login');

  const db = getDb();

  const [
    [walletRow],
    [walletExpiryRow],
    [orderStatsRow],
    recentOrders,
    addressRows,
    accountReviews,
    pendingInviteState,
  ] = await Promise.all([
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.customerWalletEntries)
      .where(eq(schema.customerWalletEntries.userId, session.user.id)),
    db
      .select({
        nextExpiry: sql<Date | null>`MIN(${schema.customerWalletEntries.expiresAt})`,
      })
      .from(schema.customerWalletEntries)
      .where(
        and(
          eq(schema.customerWalletEntries.userId, session.user.id),
          gt(schema.customerWalletEntries.amountPaise, 0),
          gt(schema.customerWalletEntries.expiresAt, new Date()),
          isNull(schema.customerWalletEntries.expiryProcessedAt),
        ),
      ),
    db
      .select({
        totalCount: sql<number>`COUNT(*)::int`,
        deliveredCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.orders.fulfillmentStatus} = 'DELIVERED')::int`,
        activeCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.orders.fulfillmentStatus} NOT IN ('DELIVERED', 'CANCELLED', 'RTO') AND ${schema.orders.paymentStatus} NOT IN ('EXPIRED', 'FAILED'))::int`,
      })
      .from(schema.orders)
      .where(eq(schema.orders.userId, session.user.id)),
    db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.userId, session.user.id))
      .orderBy(desc(schema.orders.createdAt))
      .limit(30),
    db
      .select({
        id: schema.customerAddresses.id,
        city: schema.customerAddresses.city,
        pincode: schema.customerAddresses.pincode,
        isDefault: schema.customerAddresses.isDefault,
      })
      .from(schema.customerAddresses)
      .where(eq(schema.customerAddresses.userId, session.user.id))
      .orderBy(desc(schema.customerAddresses.isDefault), desc(schema.customerAddresses.updatedAt)),
    getCustomerAccountReviewsData({
      id: session.user.id,
      vendorId: session.user.vendorId,
      phoneE164: session.user.phoneE164,
      email: session.user.email,
      emailVerified: session.user.emailVerified,
      emailIsSynthetic: session.user.emailIsSynthetic,
    }),
    session.user.email && !session.user.emailIsSynthetic
      ? getPendingInvitationBannerState(session)
      : Promise.resolve(null),
  ]);

  // Batch fetch order items for displayed orders (zero N+1 queries)
  const orderIds = recentOrders.map((o) => o.id);
  const allOrderItems =
    orderIds.length > 0
      ? await db
          .select({
            orderId: schema.orderItems.orderId,
            productId: schema.orderItems.productId,
            title: schema.orderItems.productTitleSnapshot,
            quantity: schema.orderItems.quantity,
            lineTotalPaise: schema.orderItems.lineTotalPaise,
            slug: schema.products.slug,
            village: schema.products.villageOrigin,
            images: schema.products.imageUrlsJson,
            approvalStatus: schema.products.approvalStatus,
            deletedAt: schema.products.deletedAt,
          })
          .from(schema.orderItems)
          .leftJoin(schema.products, eq(schema.orderItems.productId, schema.products.id))
          .where(inArray(schema.orderItems.orderId, orderIds))
      : [];

  const itemsByOrderId = new Map<string, typeof allOrderItems>();
  for (const item of allOrderItems) {
    const existing = itemsByOrderId.get(item.orderId);
    if (existing) existing.push(item);
    else itemsByOrderId.set(item.orderId, [item]);
  }

  // Build share context from most recent paid, non-cancelled order using already-fetched items
  const latestPaidOrder = recentOrders.find(
    (o) => o.paymentStatus === 'PAID' && o.fulfillmentStatus !== 'CANCELLED',
  );
  const latestPaidItems = latestPaidOrder ? (itemsByOrderId.get(latestPaidOrder.id) ?? []) : [];
  const accountShareContext =
    latestPaidItems.length > 0
      ? buildOrderShareContext(
          latestPaidItems
            .filter((i) => i.slug && i.approvalStatus === 'APPROVED' && i.deletedAt === null)
            .map((i) => ({
              productId: i.productId,
              slug: i.slug!,
              title: i.title,
              village: i.village ?? null,
              imageUrl: Array.isArray(i.images) ? (i.images[0] ?? null) : null,
              lineTotalPaise: i.lineTotalPaise,
            })),
        )
      : null;

  const orderRows = recentOrders.map((order) => {
    const items = itemsByOrderId.get(order.id) ?? [];
    const totalUnits = items.reduce((sum, i) => sum + i.quantity, 0);
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      createdAtIso: order.createdAt.toISOString(),
      destinationCountryCode: order.destinationCountryCode,
      isExport: order.isExport,
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      returnClaimStatus: order.returnClaimStatus,
      grandTotalPaise: order.grandTotalPaise,
      itemsSummary: formatOrderItemsSummary(
        items.map((i) => ({ title: i.title, quantity: i.quantity })),
      ),
      totalUnits,
    };
  });

  const defaultAddress = addressRows[0] ?? null;

  return (
    <AccountOverviewContent
      customerName={session.user.name}
      walletBalancePaise={Number(walletRow?.balancePaise ?? 0)}
      walletNextExpiryIso={
        walletExpiryRow?.nextExpiry
          ? new Date(walletExpiryRow.nextExpiry).toISOString()
          : null
      }
      totalOrderCount={Number(orderStatsRow?.totalCount ?? recentOrders.length)}
      activeOrderCount={Number(orderStatsRow?.activeCount ?? 0)}
      deliveredOrderCount={Number(orderStatsRow?.deliveredCount ?? 0)}
      savedAddressCount={addressRows.length}
      defaultAddressCity={defaultAddress?.city ?? null}
      defaultAddressPincode={defaultAddress?.pincode ?? null}
      pendingInvite={
        pendingInviteState
          ? {
              email: pendingInviteState.invite.email,
              roleLabel: pendingInviteState.invite.templateLabel,
              isVendor: Boolean(
                pendingInviteState.invite.vendorId ||
                  pendingInviteState.invite.templateSlug === 'vendor',
              ),
              canAcceptDirectly: pendingInviteState.canAcceptDirectly,
            }
          : null
      }
      orders={orderRows}
      pendingReviewItems={accountReviews.pendingReviewItems}
      submittedReviews={accountReviews.submittedReviews}
      shareContext={accountShareContext}
    />
  );
}
