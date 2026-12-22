import { desc, sql } from 'drizzle-orm';
import { ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requirePermission('customers:read');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().toLowerCase();
  const db = getDb();

  const [users, orderAggs, walletAggs] = await Promise.all([
    db.select().from(schema.users).orderBy(desc(schema.users.createdAt)).limit(200),
    db
      .select({
        userId: schema.orders.userId,
        orderCount: sql<number>`count(*)::int`,
        totalSpendPaise: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') THEN ${schema.orders.grandTotalPaise} ELSE 0 END), 0)::bigint`,
      })
      .from(schema.orders)
      .groupBy(schema.orders.userId),
    db
      .select({
        userId: schema.customerWalletEntries.userId,
        balancePaise: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.customerWalletEntries)
      .groupBy(schema.customerWalletEntries.userId),
  ]);

  const orderMap = new Map(orderAggs.filter((o) => o.userId).map((o) => [o.userId!, o]));
  const walletMap = new Map(walletAggs.map((w) => [w.userId, Number(w.balancePaise)]));

  const filtered = users.filter((u) => {
    if (!q) return true;
    return `${u.name} ${u.email ?? ''} ${u.phoneE164 ?? ''}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Customers Directory"
        description="View registered customer accounts, phone-only & Google accounts, lifetime paid spend, and First Rain Wallet balances."
      />

      <form
        method="GET"
        action="/admin/customers"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-frf-forest/12 bg-white p-3"
      >
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            name="q"
            defaultValue={sp.q ?? ''}
            placeholder="Search customer name, email, or phone..."
            className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs"
          />
        </div>
        <button
          type="submit"
          className="h-9 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Search
        </button>
      </form>

      {filtered.length === 0 ? (
        <EmptyState
          title="No customers found"
          description="Customer profiles appear here automatically when buyers sign in or place orders."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Contact</th>
                <th className="px-4 py-2.5 text-right">Orders</th>
                <th className="px-4 py-2.5 text-right">Lifetime Spend</th>
                <th className="px-4 py-2.5 text-right">Wallet Balance</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {filtered.map((u) => {
                const agg = orderMap.get(u.id);
                const wallet = walletMap.get(u.id) ?? 0;
                return (
                  <tr key={u.id} className="hover:bg-frf-cream/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/customers/${u.id}`}
                        className="font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {u.name}
                      </Link>
                      <span className="block font-mono text-[10px] text-frf-forest/55">
                        Joined {u.createdAt.toISOString().slice(0, 10)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px]">
                      <p className="font-mono text-frf-forest">{u.phoneE164 ?? '—'}</p>
                      <p className="text-frf-forest/60">
                        {u.emailIsSynthetic ? 'Phone-only account' : (u.email ?? '—')}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {agg?.orderCount ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-frf-forest">
                      {formatInrFromPaise(Number(agg?.totalSpendPaise ?? 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatInrFromPaise(Math.max(0, wallet))}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/customers/${u.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                      >
                        View
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
