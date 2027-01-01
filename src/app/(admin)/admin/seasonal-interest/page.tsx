import { Calendar, Download, ExternalLink, Mail, Search } from 'lucide-react';
import Link from 'next/link';
import { SeasonalInterestNotifyButton } from '@/components/admin/SeasonalInterestNotifyButton';
import {
  ConsolePageHeader,
  EmptyState,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { evaluateSeasonalWindow } from '@/lib/catalog/seasonal';
import {
  getAdminSeasonalInterestData,
  type SeasonalInterestStatusFilter,
} from '@/lib/seasonal-interest/queries';
import { getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = new Set<SeasonalInterestStatusFilter>(['ALL', 'PENDING', 'NOTIFIED']);

interface AdminSeasonalInterestPageProps {
  searchParams: Promise<{
    product_id?: string;
    status?: string;
    search_query?: string;
  }>;
}

export default async function AdminSeasonalInterestPage({
  searchParams,
}: AdminSeasonalInterestPageProps) {
  const session = await requirePermission('customers:read');
  const canNotify = session.permissions.has('promotions:manage');
  const sp = await searchParams;

  const productIdFilter =
    sp.product_id && UUID_RE.test(sp.product_id.trim()) ? sp.product_id.trim() : null;
  const rawStatus = (sp.status ?? 'ALL').toUpperCase();
  const statusFilter: SeasonalInterestStatusFilter = VALID_STATUSES.has(
    rawStatus as SeasonalInterestStatusFilter,
  )
    ? (rawStatus as SeasonalInterestStatusFilter)
    : 'ALL';
  const searchQuery = sp.search_query?.trim() ?? '';

  const [{ items, productSummaries, counts }, todayIst] = await Promise.all([
    getAdminSeasonalInterestData({
      productId: productIdFilter,
      status: statusFilter,
      searchQuery,
      limit: 200,
    }),
    Promise.resolve(getTodayIstIso()),
  ]);

  function buildUrl(
    basePath: string,
    overrides: {
      product_id?: string | null;
      status?: SeasonalInterestStatusFilter;
      search_query?: string;
    } = {},
  ) {
    const params = new URLSearchParams();
    const nextProductId =
      overrides.product_id !== undefined ? overrides.product_id : productIdFilter;
    const nextStatus = overrides.status ?? statusFilter;
    const nextSearch = overrides.search_query ?? searchQuery;

    if (nextProductId) params.set('product_id', nextProductId);
    if (nextStatus && nextStatus !== 'ALL') params.set('status', nextStatus);
    if (nextSearch) params.set('search_query', nextSearch);

    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }

  const exportUrl = buildUrl('/api/admin/seasonal-interest/export');

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Seasonal Product Interest"
        description="Track customer full names and emails requesting early notice for upcoming or resting village harvests, export waitlists, and alert waiting buyers when a seasonal harvest opens."
        actions={
          <a
            href={exportUrl}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </a>
        }
      />

      {/* KPI Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Waiting for Harvest"
          value={counts.pending}
          subtext="Buyers awaiting harvest-open email"
          href={buildUrl('/admin/seasonal-interest', { status: 'PENDING' })}
          tone={counts.pending > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Total Interest Signups"
          value={counts.total}
          subtext="Across all seasonal harvests"
          href={buildUrl('/admin/seasonal-interest', { status: 'ALL', product_id: null })}
        />
        <MetricCard
          label="Seasonal Products Tracked"
          value={counts.productsWithInterest}
          subtext="Harvests with active buyer demand"
        />
        <MetricCard
          label="Already Notified"
          value={counts.notified}
          subtext="Sent harvest-open notice"
          href={buildUrl('/admin/seasonal-interest', { status: 'NOTIFIED' })}
          tone="success"
        />
      </div>

      {/* Product Demand Summary & Harvest-Open Notify Controls */}
      {productSummaries.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/10 px-4 py-3">
            <div>
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Demand by Seasonal Harvest ({productSummaries.length})
              </h2>
              <p className="text-[11px] text-frf-forest/65">
                Filter signups by product or send a harvest-open email once ordering opens.
              </p>
            </div>
            {!canNotify && (
              <span className="rounded-full bg-frf-cream px-2.5 py-1 text-[11px] font-medium text-frf-forest/70">
                Read-only view (requires Coupons &amp; Offers permission to send alerts)
              </span>
            )}
          </div>
          <div className="divide-y divide-frf-forest/8">
            {productSummaries.map((summary) => {
              const seasonal = evaluateSeasonalWindow(
                {
                  isSeasonal: summary.isSeasonal,
                  seasonLabel: summary.seasonLabel,
                  seasonStartsOn: summary.seasonStartsOn,
                  seasonEndsOn: summary.seasonEndsOn,
                },
                todayIst,
              );
              const selected = productIdFilter === summary.productId;

              return (
                <div
                  key={summary.productId}
                  className={`flex flex-wrap items-start justify-between gap-4 px-4 py-3.5 text-xs ${
                    selected ? 'bg-frf-cream/55' : 'hover:bg-frf-cream/25'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={buildUrl('/admin/seasonal-interest', {
                          product_id: selected ? null : summary.productId,
                        })}
                        className="font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {summary.productTitle}
                      </Link>
                      {seasonal.badgeLabel && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-frf-cream px-2 py-0.5 text-[10px] font-semibold text-frf-forest">
                          <Calendar className="h-3 w-3 text-frf-terracotta" />
                          {seasonal.badgeLabel}
                        </span>
                      )}
                      <StatusBadge
                        status={
                          seasonal.status === 'IN_SEASON'
                            ? 'ACTIVE'
                            : seasonal.status === 'UPCOMING'
                              ? 'PENDING'
                              : 'ARCHIVED'
                        }
                        label={
                          seasonal.status === 'IN_SEASON'
                            ? 'In Season Now'
                            : seasonal.status === 'UPCOMING'
                              ? (seasonal.closedCtaLabel ?? 'Upcoming')
                              : seasonal.status === 'ENDED'
                                ? 'Season Ended'
                                : 'Year-Round'
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-frf-forest/70">
                      <span>
                        <strong className="font-mono text-frf-terracotta">
                          {summary.pendingCount}
                        </strong>{' '}
                        waiting
                      </span>
                      <span>
                        <strong className="font-mono text-frf-forest">
                          {summary.notifiedCount}
                        </strong>{' '}
                        notified
                      </span>
                      <span>
                        <strong className="font-mono text-frf-forest">{summary.totalCount}</strong>{' '}
                        total
                      </span>
                      <Link
                        href={`/admin/products/${summary.productId}`}
                        className="inline-flex items-center gap-1 font-semibold text-frf-forest/75 hover:text-frf-terracotta"
                      >
                        Inspect Product
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>

                  {canNotify && summary.pendingCount > 0 && (
                    <SeasonalInterestNotifyButton
                      productId={summary.productId}
                      productTitle={summary.productTitle}
                      pendingCount={summary.pendingCount}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters Toolbar */}
      <form
        method="GET"
        action="/admin/seasonal-interest"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-frf-forest/12 bg-white p-3"
      >
        <div className="flex flex-wrap items-center gap-1">
          {(['ALL', 'PENDING', 'NOTIFIED'] as const).map((tab) => {
            const active = statusFilter === tab;
            const label =
              tab === 'ALL' ? 'All' : tab === 'PENDING' ? 'Waiting' : 'Notified';
            return (
              <Link
                key={tab}
                href={buildUrl('/admin/seasonal-interest', { status: tab })}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-frf-forest text-frf-cream'
                    : 'bg-frf-cream/60 text-frf-forest hover:bg-frf-cream'
                }`}
              >
                {label}
              </Link>
            );
          })}
        </div>

        <select
          name="product_id"
          defaultValue={productIdFilter ?? ''}
          aria-label="Filter by seasonal product"
          className="h-9 rounded-lg border border-frf-forest/18 bg-white px-3 text-xs text-frf-forest"
        >
          <option value="">All seasonal products</option>
          {productSummaries.map((p) => (
            <option key={p.productId} value={p.productId}>
              {p.productTitle} ({p.totalCount})
            </option>
          ))}
        </select>

        {statusFilter !== 'ALL' && <input type="hidden" name="status" value={statusFilter} />}

        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            name="search_query"
            defaultValue={searchQuery}
            placeholder="Search full name, email, or product..."
            className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs"
          />
        </div>

        <button
          type="submit"
          className="h-9 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Apply
        </button>

        {(productIdFilter || statusFilter !== 'ALL' || searchQuery) && (
          <Link
            href="/admin/seasonal-interest"
            className="inline-flex h-9 items-center rounded-lg border border-frf-forest/15 px-3 text-xs font-semibold text-frf-forest/75 hover:bg-frf-cream"
          >
            Clear
          </Link>
        )}
      </form>

      {/* Signups Table */}
      {items.length === 0 ? (
        <EmptyState
          title="No seasonal interest signups yet"
          description="When shoppers leave their full name and email on an upcoming or resting seasonal harvest, their interest appears here automatically."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Full Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Seasonal Harvest</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Signed Up</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {items.map((row) => (
                <tr key={row.id} className="hover:bg-frf-cream/25">
                  <td className="px-4 py-3 font-semibold text-frf-forest">{row.fullName}</td>
                  <td className="px-4 py-3">
                    <a
                      href={`mailto:${row.email}`}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-frf-terracotta hover:underline"
                    >
                      <Mail className="h-3 w-3 shrink-0" />
                      {row.email}
                    </a>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/products/${row.productId}`}
                      className="font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                    >
                      {row.productTitle}
                    </Link>
                    <p className="text-[11px] text-frf-forest/60">
                      {[row.variantLabel, row.seasonLabel].filter(Boolean).join(' · ') ||
                        `${row.villageOrigin}, ${row.stateOrigin}`}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-frf-forest/70">
                    {row.source}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-frf-forest/70">
                    {row.createdAt.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3">
                    {row.notifiedAt ? (
                      <div>
                        <StatusBadge status="ACTIVE" label="Notified" />
                        <span className="mt-0.5 block font-mono text-[10px] text-frf-forest/55">
                          {row.notifiedAt.slice(0, 10)}
                        </span>
                      </div>
                    ) : (
                      <StatusBadge status="PENDING" label="Waiting" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
