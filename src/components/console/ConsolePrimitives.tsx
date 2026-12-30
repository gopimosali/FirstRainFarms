import Link from 'next/link';

export function ConsolePageHeader({
  title,
  description,
  backHref,
  backLabel,
  actions,
}: {
  title: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-frf-forest/10 pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {backHref && (
          <Link
            href={backHref}
            className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-frf-terracotta hover:underline"
          >
            ← {backLabel ?? 'Back'}
          </Link>
        )}
        <h1 className="font-heading text-xl font-bold tracking-tight text-frf-forest sm:text-2xl">
          {title}
        </h1>
        {description && <p className="mt-0.5 text-xs text-frf-forest/70 sm:text-sm">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const BADGE_STYLES: Record<string, string> = {
  // Green / Success
  PAID: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  DELIVERED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  ACTIVE: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  PUBLISHED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  PROMOTED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  VERIFIED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  PROCESSED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  CLOSED: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  // Amber / Pending
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  PENDING_REVIEW: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  UNFULFILLED: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  REQUESTED: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  UNDER_REVIEW: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  INITIATED: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  QUARANTINED: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  // Blue / In Progress
  PACKING: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  READY_TO_SHIP: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  SHIPPED: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  IN_TRANSIT: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  BATCHED_FOR_EXPORT: 'bg-indigo-50 text-indigo-800 ring-indigo-600/20',
  // Red / Alert / Cancelled
  REJECTED: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  SUSPENDED: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  CANCELLED: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  FAILED: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  EXPIRED: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  RTO: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  PAID_REFUND_REQUIRED: 'bg-rose-50 text-rose-800 ring-rose-600/20',
  REFUNDED: 'bg-purple-50 text-purple-800 ring-purple-600/20',
  PARTIALLY_REFUNDED: 'bg-purple-50 text-purple-800 ring-purple-600/20',
  // Neutral / Draft
  DRAFT: 'bg-stone-100 text-stone-700 ring-stone-500/20',
  ARCHIVED: 'bg-stone-100 text-stone-600 ring-stone-500/20',
  DEPLETED: 'bg-stone-100 text-stone-700 ring-stone-500/20',
  NONE: 'bg-stone-100 text-stone-500 ring-stone-500/15',
  HIDDEN: 'bg-stone-100 text-stone-600 ring-stone-500/20',
};

const BADGE_DEFAULT_LABELS: Record<string, string> = {
  DEPLETED: 'Finished (0 Left)',
  UNFULFILLED: 'Not Dispatched',
  RTO: 'Returned (RTO)',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const style = BADGE_STYLES[status] ?? 'bg-frf-cream text-frf-forest ring-frf-forest/15';
  const text = label ?? BADGE_DEFAULT_LABELS[status] ?? status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${style}`}
    >
      {text}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  subtext,
  href,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  href?: string;
  tone?: 'default' | 'alert' | 'success';
}) {
  const borderClass =
    tone === 'alert'
      ? 'border-frf-terracotta/30 bg-amber-50/40'
      : tone === 'success'
        ? 'border-emerald-700/20 bg-white'
        : 'border-frf-forest/12 bg-white';

  const content = (
    <div
      className={`rounded-xl border p-4 shadow-2xs transition ${borderClass} ${
        href ? 'hover:border-frf-forest/35 hover:shadow-xs' : ''
      }`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/60">
        {label}
      </p>
      <p className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-frf-forest">
        {value}
      </p>
      {subtext && <p className="mt-1 text-xs text-frf-forest/65">{subtext}</p>}
    </div>
  );

  return href ? <Link href={href}>{content}</Link> : content;
}

export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-frf-forest/20 bg-white px-6 py-12 text-center">
      <p className="font-heading text-base font-bold text-frf-forest">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs text-frf-forest/70">{description}</p>
      {actionHref && actionLabel && (
        <Link
          href={actionHref}
          className="mt-4 inline-flex h-9 items-center rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          {actionLabel}
        </Link>
      )}
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  baseHref,
  extraParams,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  baseHref: string;
  extraParams?: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) {
    return (
      <div className="flex items-center justify-between text-xs text-frf-forest/65">
        <span>Showing {totalItems} record{totalItems === 1 ? '' : 's'}</span>
      </div>
    );
  }

  function buildUrl(targetPage: number) {
    const params = new URLSearchParams();
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v) params.set(k, v);
      }
    }
    if (targetPage > 1) params.set('page', String(targetPage));
    const qs = params.toString();
    return qs ? `${baseHref}?${qs}` : baseHref;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-frf-forest/10 pt-3 text-xs text-frf-forest/70">
      <span>
        Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalItems} total)
      </span>
      <div className="flex items-center gap-1.5">
        {page > 1 && (
          <Link
            href={buildUrl(page - 1)}
            className="rounded-md border border-frf-forest/20 bg-white px-3 py-1.5 font-semibold text-frf-forest hover:bg-frf-cream"
          >
            ← Previous
          </Link>
        )}
        {page < totalPages && (
          <Link
            href={buildUrl(page + 1)}
            className="rounded-md border border-frf-forest/20 bg-white px-3 py-1.5 font-semibold text-frf-forest hover:bg-frf-cream"
          >
            Next →
          </Link>
        )}
      </div>
    </div>
  );
}
