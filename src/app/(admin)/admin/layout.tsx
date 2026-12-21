import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';

export const dynamic = 'force-dynamic';

const ADMIN_NAV = [
  { href: '/admin', label: 'Command Center' },
  { href: '/admin/orders', label: 'Orders' },
  { href: '/admin/catalog', label: 'Catalog & Stock' },
  { href: '/admin/vendors', label: 'Vendors & Payouts' },
  { href: '/admin/settings', label: 'Payment & Settings' },
  { href: '/admin/staff', label: 'Staff & Invites' },
  { href: '/admin/audit', label: 'Audit Logs' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) redirect('/login');

  const hasAnyAdminPerm =
    session.permissions.has('reports:view') ||
    session.permissions.has('orders:read') ||
    session.permissions.has('products:write') ||
    session.permissions.has('vendors:manage') ||
    session.permissions.has('users:manage');

  if (!hasAnyAdminPerm) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="font-heading text-2xl font-bold text-frf-forest">Access Restricted</h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Your account does not have First Rain Farms staff permissions.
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
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6 overflow-x-auto">
            <Link href="/admin" className="shrink-0 font-heading text-sm font-bold text-frf-ochre">
              FRF Admin
            </Link>
            <nav className="flex items-center gap-4 text-xs font-medium">
              {ADMIN_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="whitespace-nowrap text-frf-cream/85 hover:text-frf-ochre"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <Link href="/" className="shrink-0 text-xs font-semibold text-frf-ochre hover:underline">
            Storefront ↗
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
