import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { AccountProfileWorkspace } from '@/components/store/account-profile-workspace';
import { serializeSavedAddress } from '@/lib/account/addresses';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

export default async function AccountProfilePage() {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login?next=/account/profile');

  const db = getDb();
  const [[userRow], addressRows, supportSettings] = await Promise.all([
    db
      .select({
        name: schema.users.name,
        email: schema.users.email,
        emailVerified: schema.users.emailVerified,
        emailIsSynthetic: schema.users.emailIsSynthetic,
        phoneE164: schema.users.phoneE164,
        phoneNumberVerified: schema.users.phoneNumberVerified,
        marketingOptIn: schema.users.marketingOptIn,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, session.user.id))
      .limit(1),
    db
      .select()
      .from(schema.customerAddresses)
      .where(eq(schema.customerAddresses.userId, session.user.id))
      .orderBy(desc(schema.customerAddresses.isDefault), desc(schema.customerAddresses.updatedAt)),
    getPaymentSupportSettings(),
  ]);

  if (!userRow) redirect('/login');

  const canCloseAccount = !session.user.vendorId && session.permissions.size === 0;

  return (
    <div className="space-y-6">
      <header className="border-b border-frf-forest/10 pb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-frf-terracotta">
          Account Settings
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight text-frf-forest sm:text-3xl">
          Profile &amp; Delivery Addresses
        </h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          Update your contact details, saved delivery addresses, and seasonal harvest alerts.
        </p>
      </header>

      <AccountProfileWorkspace
        initial={{
          name: userRow.name,
          email: userRow.emailIsSynthetic ? null : userRow.email,
          emailVerified: userRow.emailVerified && !userRow.emailIsSynthetic,
          phoneE164: userRow.phoneE164,
          phoneVerified: userRow.phoneNumberVerified,
          marketingOptIn: userRow.marketingOptIn,
          createdAtIso: userRow.createdAt.toISOString(),
          canCloseAccount,
          supportEmail: supportSettings.support_email,
          savedAddresses: addressRows.map(serializeSavedAddress),
        }}
      />
    </div>
  );
}
