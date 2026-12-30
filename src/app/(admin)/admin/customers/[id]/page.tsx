import { desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminCustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission('customers:read');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[user], orders, walletEntries, [walletBal]] = await Promise.all([
    db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1),
    db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.userId, id))
      .orderBy(desc(schema.orders.createdAt))
      .limit(30),
    db
      .select()
      .from(schema.customerWalletEntries)
      .where(eq(schema.customerWalletEntries.userId, id))
      .orderBy(desc(schema.customerWalletEntries.createdAt))
      .limit(30),
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.customerWalletEntries)
      .where(eq(schema.customerWalletEntries.userId, id)),
  ]);

  if (!user) notFound();

  const paidSpend = orders
    .filter((o) => o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED')
    .reduce((sum, o) => sum + o.grandTotalPaise, 0);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={user.name}
        description={`${user.phoneE164 ?? 'No phone'} · ${user.emailIsSynthetic ? 'Phone-only customer' : (user.email ?? 'No email')}`}
        backHref="/admin/customers"
        backLabel="Back to Customers"
        actions={<StatusBadge status={user.status} />}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="Lifetime Paid Spend" value={formatInrFromPaise(paidSpend)} tone="success" />
        <MetricCard label="Orders Placed" value={orders.length} />
        <MetricCard
          label="First Rain Wallet"
          value={formatInrFromPaise(Math.max(0, Number(walletBal?.balancePaise ?? 0)))}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <div className="border-b border-frf-forest/10 px-4 py-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">Order History</h2>
          </div>
          <div className="divide-y divide-frf-forest/8 text-xs">
            {orders.length === 0 ? (
              <p className="px-4 py-6 text-center text-frf-forest/60">No orders placed yet.</p>
            ) : (
              orders.map((o) => (
                <Link
                  key={o.id}
                  href={`/admin/orders/${o.id}`}
                  className="flex items-center justify-between px-4 py-2.5 hover:bg-frf-cream/35"
                >
                  <div>
                    <p className="font-mono font-bold text-frf-forest">{o.orderNumber}</p>
                    <p className="text-[11px] text-frf-forest/60">
                      {o.createdAt.toISOString().slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={o.paymentStatus} />
                    <span className="font-mono font-bold">{formatInrFromPaise(o.grandTotalPaise)}</span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <div className="border-b border-frf-forest/10 px-4 py-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Wallet Transaction History
            </h2>
          </div>
          <div className="divide-y divide-frf-forest/8 text-xs">
            {walletEntries.length === 0 ? (
              <p className="px-4 py-6 text-center text-frf-forest/60">No wallet activity yet.</p>
            ) : (
              walletEntries.map((w) => (
                <div key={w.id} className="flex items-center justify-between px-4 py-2.5">
                  <div>
                    <p className="font-mono font-semibold text-frf-forest">{w.entryType}</p>
                    <p className="text-[11px] text-frf-forest/60">
                      {w.createdAt.toISOString().slice(0, 10)}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-bold ${
                      w.amountPaise >= 0 ? 'text-emerald-800' : 'text-rose-700'
                    }`}
                  >
                    {w.amountPaise >= 0 ? '+' : ''}
                    {formatInrFromPaise(w.amountPaise)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
