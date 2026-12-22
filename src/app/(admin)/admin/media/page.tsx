import { Search } from 'lucide-react';
import Link from 'next/link';
import { saveMediaAltTextAction } from '@/app/(admin)/admin/catalog-actions';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { MediaUploadDropzone } from '@/components/console/MediaUploadDropzone';
import { requireAnyPermission } from '@/lib/auth/guards';
import { getCentralMediaLibrary } from '@/lib/media/library';

export const dynamic = 'force-dynamic';

function formatBytes(bytes: number | null): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default async function AdminMediaLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; usage?: string }>;
}) {
  const session = await requireAnyPermission(['products:read', 'media:manage']);
  const canWrite = session.permissions.has('media:manage');
  const canPromotePublic =
    session.permissions.has('products:approve') || session.permissions.has('vendors:manage');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().toLowerCase();
  const usageFilter = sp.usage ?? 'all';

  const allAssets = await getCentralMediaLibrary();
  const unusedCount = allAssets.filter((a) => a.usedByProducts.length === 0).length;
  const usedCount = allAssets.length - unusedCount;

  const filtered = allAssets.filter((a) => {
    if (usageFilter === 'used' && a.usedByProducts.length === 0) return false;
    if (usageFilter === 'unused' && a.usedByProducts.length > 0) return false;
    if (q) {
      const hay = `${a.filename} ${a.url} ${a.altText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const r2Configured = Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Photos & Media"
        description="Upload and manage product and brand photos in one place, add photo descriptions, and see which photos are used on your store."
      />

      {canWrite && (
        <MediaUploadDropzone r2Configured={r2Configured} canPromotePublic={canPromotePublic} />
      )}

      {/* Filter Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'all', label: `All Assets (${allAssets.length})` },
            { key: 'used', label: `Used in Products (${usedCount})` },
            { key: 'unused', label: `Unused Media (${unusedCount})` },
          ].map((tab) => (
            <Link
              key={tab.key}
              href={tab.key === 'all' ? '/admin/media' : `/admin/media?usage=${tab.key}`}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                usageFilter === tab.key
                  ? 'bg-frf-forest text-frf-cream'
                  : 'border border-frf-forest/15 bg-white text-frf-forest hover:bg-frf-cream'
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </div>

        <form method="GET" action="/admin/media" className="flex items-center gap-1.5">
          {usageFilter !== 'all' && <input type="hidden" name="usage" value={usageFilter} />}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
            <input
              type="search"
              name="q"
              defaultValue={sp.q ?? ''}
              placeholder="Search filename or alt text..."
              className="h-9 w-60 rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs"
            />
          </div>
          <button
            type="submit"
            className="h-9 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream"
          >
            Search
          </button>
        </form>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No media assets found"
          description="Try another filter or upload new WebP product images above."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((asset) => (
            <div
              key={asset.id}
              className="flex flex-col overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs"
            >
              <div className="relative aspect-4/3 bg-frf-cream/50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={asset.url}
                  alt={asset.altText || asset.filename}
                  className="h-full w-full object-cover"
                />
                <div className="absolute right-2 top-2 flex gap-1">
                  <StatusBadge
                    status={asset.usedByProducts.length > 0 ? 'ACTIVE' : 'DRAFT'}
                    label={
                      asset.usedByProducts.length > 0
                        ? `Used (${asset.usedByProducts.length})`
                        : 'Unused'
                    }
                  />
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between space-y-2.5 p-3 text-xs">
                <div>
                  <p className="truncate font-semibold text-frf-forest" title={asset.filename}>
                    {asset.filename}
                  </p>
                  <p className="font-mono text-[10px] text-frf-forest/55">
                    {asset.mimeType} · {formatBytes(asset.sizeBytes)} · {asset.source}
                  </p>
                  <p className="mt-1 truncate font-mono text-[10px] text-frf-forest/65">
                    {asset.url}
                  </p>

                  {asset.usedByProducts.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {asset.usedByProducts.map((p) => (
                        <Link
                          key={p.id}
                          href={`/admin/products/${p.id}`}
                          className="rounded bg-frf-cream px-1.5 py-0.5 text-[10px] font-semibold text-frf-forest hover:text-frf-terracotta"
                        >
                          {p.title.slice(0, 22)}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                {canWrite && (
                  <form action={saveMediaAltTextAction} className="flex gap-1 pt-1">
                    <input type="hidden" name="url" value={asset.url} />
                    <input
                      type="text"
                      name="alt_text"
                      defaultValue={asset.altText}
                      placeholder="Alt text for SEO & a11y..."
                      className="h-7 flex-1 rounded-md border border-frf-forest/18 px-2 text-[11px]"
                    />
                    <button
                      type="submit"
                      className="h-7 rounded-md bg-frf-forest px-2 text-[10px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Save
                    </button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
