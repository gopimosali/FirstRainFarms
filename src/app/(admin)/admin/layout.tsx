import { eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ConsoleShell, type ConsoleSwitcherLink } from '@/components/console/ConsoleShell';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { buildAdminNavGroups } from '@/lib/console/navigation';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login');

  const hasAnyAdminPerm =
    session.permissions.has('reports:view') ||
    session.permissions.has('orders:read') ||
    session.permissions.has('products:read') ||
    session.permissions.has('products:write') ||
    session.permissions.has('vendors:manage') ||
    session.permissions.has('users:manage');

  if (!hasAnyAdminPerm || session.user.vendorId) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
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
  const [[orderBadge], [productBadge], [claimBadge]] = await Promise.all([
    db
      .select({
        cnt: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} = 'PENDING' OR (${schema.orders.paymentStatus} = 'PAID' AND ${schema.orders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP')) THEN 1 ELSE 0 END), 0)::int`,
      })
      .from(schema.orders),
    db
      .select({
        cnt: sql<number>`COALESCE(SUM(CASE WHEN ${schema.products.approvalStatus} = 'PENDING_REVIEW' THEN 1 ELSE 0 END), 0)::int`,
      })
      .from(schema.products),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(schema.claims)
      .where(eq(schema.claims.status, 'REQUESTED')),
  ]);

  const navGroups = buildAdminNavGroups(session.permissions, {
    pendingOrders: orderBadge?.cnt ?? 0,
    pendingApprovals: productBadge?.cnt ?? 0,
    openClaims: claimBadge?.cnt ?? 0,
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
