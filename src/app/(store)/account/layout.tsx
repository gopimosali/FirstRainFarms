import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { AccountShell } from '@/components/store/account-shell';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login');

  const db = getDb();
  const [[userRow], supportSettings] = await Promise.all([
    db
      .select({
        name: schema.users.name,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, session.user.id))
      .limit(1),
    getPaymentSupportSettings(),
  ]);

  const hasAdminAccess = !session.user.vendorId && session.permissions.size > 0;
  const hasStaffAccess = !session.user.vendorId && session.permissions.size > 0;
  const hasVendorAccess = Boolean(session.user.vendorId && session.permissions.size > 0);
  const contactLabel =
    session.user.phoneE164 ?? (!session.user.emailIsSynthetic ? (session.user.email ?? '') : '');

  return (
    <AccountShell
      user={{
        name: userRow?.name ?? session.user.name,
        contactLabel,
        memberSinceIso: userRow?.createdAt ? userRow.createdAt.toISOString() : null,
        hasAdminAccess,
        hasStaffAccess,
        hasVendorAccess,
        supportEmail: supportSettings.support_email,
      }}
    >
      {children}
    </AccountShell>
  );
}
