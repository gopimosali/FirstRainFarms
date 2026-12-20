import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';

export const dynamic = 'force-dynamic';

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login');

  if (!session.user.vendorId || !session.permissions.has('orders:read')) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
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

  return (
    <div className="min-h-screen bg-frf-cream">
      <header className="sticky top-0 z-30 border-b border-frf-forest/15 bg-frf-forest text-frf-cream">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <Link href="/vendor" className="font-heading text-sm font-bold text-frf-ochre">
            First Rain · Producer Portal
          </Link>
          <Link href="/" className="text-xs font-semibold text-frf-cream/85 hover:text-frf-ochre">
            Storefront ↗
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
    </div>
  );
}
