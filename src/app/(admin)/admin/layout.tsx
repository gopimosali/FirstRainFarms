import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AdminConsoleShell } from '@/components/admin/AdminConsoleShell';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';

export const dynamic = 'force-dynamic';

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
    <AdminConsoleShell
      userName={session.user.name}
      userEmail={session.user.email ?? ''}
    >
      {children}
    </AdminConsoleShell>
  );
}
