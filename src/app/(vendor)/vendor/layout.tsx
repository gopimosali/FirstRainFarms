import { and, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PendingInviteBanner } from '@/components/auth/PendingInviteBanner';
import { ConsoleShell } from '@/components/console/ConsoleShell';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getPendingInvitationBannerState } from '@/lib/auth/invitations';
import { buildVendorNavGroups } from '@/lib/console/navigation';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login?next=/vendor');

  if (!session.user.vendorId || session.permissions.size === 0) {
    const pendingInviteState = session.user.email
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
        <h1 className="font-heading text-2xl font-bold text-frf-forest">
          Producer Portal Access Required
        </h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Only invited First Rain Farms village producers with a verified Google account can open
          this portal.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream"
        >
          Back to Storefront
        </Link>
      </div>
    );
  }

  const db = getDb();
  const [[vendor], [pendingOrderCount]] = await Promise.all([
    db
      .select({ businessName: schema.vendors.businessName })
      .from(schema.vendors)
      .where(eq(schema.vendors.id, session.user.vendorId))
      .limit(1),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(schema.vendorOrders)
      .where(
        and(
          eq(schema.vendorOrders.vendorId, session.user.vendorId),
          sql`${schema.vendorOrders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING')`,
        ),
      ),
  ]);

  const navGroups = buildVendorNavGroups(session.permissions, {
    pendingOrders: pendingOrderCount?.cnt ?? 0,
  });

  return (
    <ConsoleShell
      consoleName={vendor?.businessName ?? 'Vendor Console'}
      consoleShortCode="VN"
      rootHref="/vendor"
      navGroups={navGroups}
      userName={session.user.name}
      userEmail={session.user.email ?? ''}
      roleLabel="Village Producer"
    >
      {children}
    </ConsoleShell>
  );
}
