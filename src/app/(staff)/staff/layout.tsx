import { eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PendingInviteBanner } from '@/components/auth/PendingInviteBanner';
import { ConsoleShell, type ConsoleSwitcherLink } from '@/components/console/ConsoleShell';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getPendingInvitationBannerState } from '@/lib/auth/invitations';
import { buildStaffNavGroups } from '@/lib/console/navigation';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login?next=/staff');

  const isInternalStaff = session.permissions.size > 0 && !session.user.vendorId;
  if (!isInternalStaff) {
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
        <h1 className="font-heading text-2xl font-bold text-frf-forest">Staff Access Required</h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Only verified internal First Rain Farms staff members can access the Operations Desk.
        </p>
        <Link
          href={session.user.vendorId ? '/vendor' : '/'}
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream"
        >
          Return Home
        </Link>
      </div>
    );
  }

  const db = getDb();
  const [[approvals], [readyShip], [claims]] = await Promise.all([
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(schema.products)
      .where(eq(schema.products.approvalStatus, 'PENDING_REVIEW')),
    db
      .select({
        cnt: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') AND ${schema.orders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','PARTIALLY_SHIPPED') THEN 1 ELSE 0 END), 0)::int`,
      })
      .from(schema.orders),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(schema.claims)
      .where(eq(schema.claims.status, 'REQUESTED')),
  ]);

  const navGroups = buildStaffNavGroups(session.permissions, {
    pendingApprovals: approvals?.cnt ?? 0,
    readyToShip: readyShip?.cnt ?? 0,
    openClaims: claims?.cnt ?? 0,
  });

  const canOpenAdmin =
    session.permissions.has('vendors:manage') ||
    session.permissions.has('users:manage') ||
    session.permissions.has('settings:manage') ||
    session.permissions.has('payments:verify') ||
    session.permissions.has('reports:view');

  const consoleLinks: ConsoleSwitcherLink[] = canOpenAdmin
    ? [
        { href: '/admin', label: 'Admin Console' },
        { href: '/staff', label: 'Staff Desk', active: true },
      ]
    : [{ href: '/staff', label: 'Staff Desk', active: true }];

  return (
    <ConsoleShell
      consoleName="Staff Operations"
      consoleShortCode="OP"
      rootHref="/staff"
      navGroups={navGroups}
      userName={session.user.name}
      userEmail={session.user.email ?? ''}
      roleLabel="Internal Staff"
      consoleLinks={consoleLinks}
    >
      {children}
    </ConsoleShell>
  );
}
