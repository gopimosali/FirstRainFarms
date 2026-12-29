import Link from 'next/link';
import { desc, eq, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { Clock, Package, ShieldCheck, Star, UserCog, Wallet } from 'lucide-react';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { PendingInviteBanner } from '@/components/auth/PendingInviteBanner';
import { VillageHarvestShareCard } from '@/components/store/VillageHarvestShareCard';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getPendingInvitationBannerState } from '@/lib/auth/invitations';
import { buildOrderShareContext } from '@/lib/brand/harvest-share';
import { getDb, schema } from '@/lib/db';
import { getCustomerAccountReviewsData } from '@/lib/reviews/queries';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login');

  const db = getDb();

  const [[walletRow], recentOrders, supportSettings, accountReviews] = await Promise.all([
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.customerWalletEntries)
      .where(eq(schema.customerWalletEntries.userId, session.user.id)),
    db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.userId, session.user.id))
      .orderBy(desc(schema.orders.createdAt))
      .limit(15),
    getPaymentSupportSettings(),
    getCustomerAccountReviewsData({
      id: session.user.id,
      vendorId: session.user.vendorId,
      phoneE164: session.user.phoneE164,
      email: session.user.email,
      emailVerified: session.user.emailVerified,
      emailIsSynthetic: session.user.emailIsSynthetic,
    }),
  ]);

  const walletBalancePaise = Number(walletRow?.balancePaise ?? 0);
  const hasAdminAccess = !session.user.vendorId && session.permissions.size > 0;
  const hasStaffAccess = !session.user.vendorId && session.permissions.size > 0;
  const hasVendorAccess = Boolean(session.user.vendorId && session.permissions.size > 0);

  const pendingInviteState =
    session.user.email && !session.user.emailIsSynthetic
      ? await getPendingInvitationBannerState(session)
      : null;

  // Build a subtle share prompt from the shopper's most recent paid, non-cancelled order
  const latestPaidOrder = recentOrders.find(
    (o) => o.paymentStatus === 'PAID' && o.fulfillmentStatus !== 'CANCELLED',
  );
  let accountShareContext = null;
  if (latestPaidOrder) {
    const paidItems = await db
      .select({
        productId: schema.orderItems.productId,
        title: schema.orderItems.productTitleSnapshot,
        lineTotalPaise: schema.orderItems.lineTotalPaise,
        slug: schema.products.slug,
        village: schema.products.villageOrigin,
        images: schema.products.imageUrlsJson,
        approvalStatus: schema.products.approvalStatus,
        deletedAt: schema.products.deletedAt,
      })
      .from(schema.orderItems)
      .leftJoin(schema.products, eq(schema.orderItems.productId, schema.products.id))
      .where(eq(schema.orderItems.orderId, latestPaidOrder.id));

    accountShareContext = buildOrderShareContext(
      paidItems
        .filter((i) => i.slug && i.approvalStatus === 'APPROVED' && i.deletedAt === null)
        .map((i) => ({
          productId: i.productId,
          slug: i.slug!,
          title: i.title,
          village: i.village ?? null,
          imageUrl: Array.isArray(i.images) ? (i.images[0] ?? null) : null,
          lineTotalPaise: i.lineTotalPaise,
        })),
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
            Welcome Back
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold text-frf-forest">
            {session.user.name}
          </h1>
          <p className="mt-1 text-sm text-frf-forest/70">
            {session.user.phoneE164 ?? (!session.user.emailIsSynthetic ? session.user.email : '')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasAdminAccess && (
            <Link
              href="/admin"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <ShieldCheck className="h-4 w-4 text-frf-ochre" />
              Admin Console
            </Link>
          )}
          {hasStaffAccess && (
            <Link
              href="/staff"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-frf-forest/25 bg-white px-4 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
            >
              Staff Operations Desk
            </Link>
          )}
          {hasVendorAccess && (
            <Link
              href="/vendor"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-frf-forest/25 bg-white px-4 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
            >
              Vendor Console
            </Link>
          )}
          <Link
            href="/account/profile"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-frf-forest/25 bg-white px-4 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:bg-frf-cream/60"
          >
            <UserCog className="h-3.5 w-3.5 text-frf-terracotta" />
            Profile
          </Link>
          <LogoutButton variant="pill" label="Log out" redirectTo="/login" />
        </div>
      </div>

      {pendingInviteState && (
        <div className="mt-6">
          <PendingInviteBanner
            email={pendingInviteState.invite.email}
            roleLabel={pendingInviteState.invite.templateLabel}
            isVendor={Boolean(
              pendingInviteState.invite.vendorId ||
                pendingInviteState.invite.templateSlug === 'vendor',
            )}
            canAcceptDirectly={pendingInviteState.canAcceptDirectly}
          />
        </div>
      )}

      {/* Wallet Card */}
      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <div className="frf-paper-card rounded-3xl p-6">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            <Wallet className="h-4 w-4" />
            First Rain Wallet Balance
          </p>
          <p className="mt-2 font-heading text-3xl font-bold tabular-nums text-frf-forest">
            {formatInrFromPaise(Math.max(0, walletBalancePaise))}
          </p>
          <p className="mt-1 text-xs text-frf-forest/65">
            Usable on prepaid orders across India &amp; weekly international dispatch.
          </p>
        </div>

        <div className="frf-paper-card rounded-3xl p-6">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            <Package className="h-4 w-4" />
            Orders Placed
          </p>
          <p className="mt-2 font-heading text-3xl font-bold tabular-nums text-frf-forest">
            {recentOrders.length}
          </p>
          <p className="mt-1 text-xs text-frf-forest/65">
            Need help with an order or your account? Email{' '}
            <a
              href={`mailto:${supportSettings.support_email}`}
              className="font-semibold text-frf-terracotta hover:underline"
            >
              {supportSettings.support_email}
            </a>
            .
          </p>
        </div>
      </div>

      {/* Delivered Items Ready to Review */}
      {accountReviews.pendingReviewItems.length > 0 && (
        <section className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
                Verified Buyer Feedback
              </p>
              <h2 className="font-heading text-xl font-bold text-frf-forest">
                Delivered Harvests Ready to Review ({accountReviews.pendingReviewItems.length})
              </h2>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {accountReviews.pendingReviewItems.map((item) => (
              <div
                key={item.orderItemId}
                className="frf-paper-card flex flex-col justify-between gap-3 rounded-2xl p-4"
              >
                <div>
                  <p className="text-[11px] font-semibold text-frf-terracotta">
                    {item.villageOrigin} · Order {item.orderNumber}
                  </p>
                  <p className="mt-0.5 font-heading text-base font-bold text-frf-forest">
                    {item.productTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-frf-forest/65">
                    {item.variantLabel}
                    {item.batchCode ? ` · Batch ${item.batchCode}` : ''}
                  </p>
                </div>
                <Link
                  href={`/products/${item.productSlug}#write-review`}
                  className="inline-flex min-h-10 w-fit items-center gap-1.5 rounded-full bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                >
                  <Star className="h-3.5 w-3.5 fill-frf-ochre text-frf-ochre" />
                  Rate &amp; Review This Harvest
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Order History */}
      <section className="mt-10">
        <h2 className="font-heading text-xl font-bold text-frf-forest">Your Orders</h2>
        {recentOrders.length === 0 ? (
          <div className="frf-paper-card mt-4 rounded-3xl p-8 text-center">
            <p className="text-sm text-frf-forest/75">You haven’t placed an order yet.</p>
            <Link
              href="/shop"
              className="mt-4 inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Browse Village Harvests
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {recentOrders.map((o) => {
              const isCancelled = o.fulfillmentStatus === 'CANCELLED';
              const isExpired = !isCancelled && o.paymentStatus === 'EXPIRED';
              const badgeClass = isCancelled || isExpired
                ? 'bg-rose-50 text-rose-700'
                : o.paymentStatus === 'PAID'
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-amber-50 text-amber-800';
              const badgeText = isCancelled
                ? 'Cancelled'
                : isExpired
                  ? 'Payment Expired'
                  : `${o.paymentStatus} · ${o.fulfillmentStatus}`;

              return (
                <Link
                  key={o.id}
                  href={`/order-success/${o.id}`}
                  className="frf-paper-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 hover:shadow-md"
                >
                  <div>
                    <p className="font-mono text-sm font-bold text-frf-forest">{o.orderNumber}</p>
                    <p className="text-xs text-frf-forest/65">
                      {o.createdAt.toISOString().slice(0, 10)} · {o.destinationCountryCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${badgeClass}`}>
                      {badgeText}
                    </span>
                    <span className="font-heading text-base font-bold tabular-nums text-frf-forest">
                      {formatInrFromPaise(o.grandTotalPaise)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Submitted Reviews */}
      {accountReviews.submittedReviews.length > 0 && (
        <section className="mt-10">
          <h2 className="font-heading text-xl font-bold text-frf-forest">
            Your Verified Reviews ({accountReviews.submittedReviews.length})
          </h2>
          <div className="mt-4 space-y-3">
            {accountReviews.submittedReviews.map((review) => (
              <div
                key={review.id}
                className="frf-paper-card rounded-2xl p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      href={`/products/${review.productSlug}#customer-reviews`}
                      className="font-heading text-sm font-bold text-frf-forest hover:text-frf-terracotta"
                    >
                      {review.productTitle}
                    </Link>
                    <p className="text-[11px] text-frf-forest/60">
                      {review.variantLabel} · {'★'.repeat(review.rating)} ({review.rating}/5)
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      review.status === 'PUBLISHED'
                        ? 'bg-emerald-50 text-emerald-800'
                        : review.status === 'PENDING'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {review.status === 'PENDING' && <Clock className="h-3 w-3" />}
                    {review.status === 'PUBLISHED'
                      ? 'Published'
                      : review.status === 'PENDING'
                        ? 'Pending Moderation'
                        : 'Hidden'}
                  </span>
                </div>
                {review.title && (
                  <p className="mt-2 text-xs font-bold text-frf-forest">{review.title}</p>
                )}
                {review.body && (
                  <p className="mt-1 text-xs text-frf-forest/75">{review.body}</p>
                )}
                {review.vendorReply && (
                  <p className="mt-2 rounded-xl bg-frf-cream/70 px-3 py-2 text-[11px] text-frf-forest/80">
                    <strong>Producer reply:</strong> {review.vendorReply}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {accountShareContext && (
        <div className="mt-8">
          <VillageHarvestShareCard share={accountShareContext} variant="compact" />
        </div>
      )}
    </div>
  );
}
