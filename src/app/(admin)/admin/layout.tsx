import { sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PendingInviteBanner } from '@/components/auth/PendingInviteBanner';
import { ConsoleShell, type ConsoleSwitcherLink } from '@/components/console/ConsoleShell';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getPendingInvitationBannerState } from '@/lib/auth/invitations';
import { buildAdminNavGroups } from '@/lib/console/navigation';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login?next=/admin');

  const hasAnyAdminPerm = session.permissions.size > 0;

  if (!hasAnyAdminPerm || session.user.vendorId) {
    const pendingInviteState =
      !session.user.vendorId && session.user.email
        ? await getPendingInvitationBannerState(session)
        : null;

    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        {pendingInviteState && (
          <div className="mb-8">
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
        <h1 className="font-heading text-2xl font-bold text-frf-forest">Access Restricted</h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Your account does not have First Rain Farms platform administration permissions.
        </p>
        <Link
          href={session.user.vendorId ? '/vendor' : '/'}
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream"
        >
          {session.user.vendorId ? 'Go to Vendor Console' : 'Back to Storefront'}
        </Link>
      </div>
    );
  }

  const db = getDb();
  const badgeRows = await db.execute<{
    pending_orders: number;
    pending_approvals: number;
    open_claims: number;
    pending_reviews: number;
    pending_seasonal_interest: number;
  }>(sql`
    SELECT
      (SELECT COALESCE(SUM(CASE WHEN payment_status = 'PENDING' OR (payment_status IN ('PAID','PARTIALLY_REFUNDED') AND fulfillment_status IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','PARTIALLY_SHIPPED')) THEN 1 ELSE 0 END), 0)::int FROM public.orders) AS pending_orders,
      (SELECT COALESCE(SUM(CASE WHEN approval_status = 'PENDING_REVIEW' THEN 1 ELSE 0 END), 0)::int FROM public.products) AS pending_approvals,
      (SELECT count(*)::int FROM public.claims WHERE status = 'REQUESTED') AS open_claims,
      (SELECT count(*)::int FROM public.product_reviews WHERE status = 'PENDING') AS pending_reviews,
      (SELECT count(*)::int FROM public.seasonal_product_interests WHERE notified_at IS NULL) AS pending_seasonal_interest
  `);
  const badges = badgeRows.rows[0];

  const navGroups = buildAdminNavGroups(session.permissions, {
    pendingOrders: Number(badges?.pending_orders ?? 0),
    pendingApprovals: Number(badges?.pending_approvals ?? 0),
    openClaims: Number(badges?.open_claims ?? 0),
    pendingReviews: Number(badges?.pending_reviews ?? 0),
    pendingSeasonalInterest: Number(badges?.pending_seasonal_interest ?? 0),
  });

  const consoleLinks: ConsoleSwitcherLink[] = [
    { href: '/admin', label: 'Admin Console', active: true },
    { href: '/staff', label: 'Staff Desk' },
  ];

  const roleLabel = session.permissions.has('users:manage') ? 'Super Admin' : 'Admin Staff';

  return (
    <ConsoleShell
      consoleName="Admin Console"
      consoleShortCode="FR"
      rootHref="/admin"
      navGroups={navGroups}
      userName={session.user.name}
      userEmail={session.user.email ?? ''}
      roleLabel={roleLabel}
      consoleLinks={consoleLinks}
    >
      {children}
    </ConsoleShell>
  );
}
