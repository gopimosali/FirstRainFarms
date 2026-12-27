import { BookOpen, Code2, Compass, FileText, Search, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { MarkdownRenderer } from '@/components/admin/MarkdownRenderer';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { ALL_PERMISSIONS, type Permission } from '@/lib/auth/permissions';
import {
  CORE_GUIDE_DOCS,
  MODULE_GUIDE_DOCS,
  loadGuideDocument,
  searchGuideDocuments,
} from '@/lib/docs/registry';

export const dynamic = 'force-dynamic';

const AUDIENCE_BADGE: Record<string, string> = {
  Staff: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  'Dev & AI': 'bg-indigo-50 text-indigo-800 ring-indigo-600/20',
  Setup: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  Brand: 'bg-orange-50 text-frf-terracotta ring-frf-terracotta/25',
  'Module Spec': 'bg-stone-100 text-stone-700 ring-stone-500/20',
};

function CoreIcon({ slug }: { slug: string }) {
  if (slug === 'staff') return <BookOpen className="h-4 w-4 shrink-0" />;
  if (slug === 'developer') return <Code2 className="h-4 w-4 shrink-0" />;
  if (slug === 'onboarding') return <Compass className="h-4 w-4 shrink-0" />;
  return <Sparkles className="h-4 w-4 shrink-0" />;
}

export default async function AdminUserGuidePage({
  searchParams,
}: {
  searchParams: Promise<{ doc?: string; q?: string }>;
}) {
  await requireAnyPermission(Array.from(ALL_PERMISSIONS) as Permission[]);
  const sp = await searchParams;
  const searchQuery = (sp.q ?? '').trim();

  const [{ entry, content, headings }, searchHits] = await Promise.all([
    loadGuideDocument(sp.doc),
    searchQuery.length >= 2 ? searchGuideDocuments(searchQuery) : Promise.resolve([]),
  ]);

  const tocHeadings = headings.filter((h) => h.level === 2);
  const isModuleDoc = entry.group === 'modules';

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Internal User Guide"
        description="Live handbook for First Rain Farms staff, founders, and developers — synced directly from repository docs."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-frf-forest/15 bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-frf-forest/75">
            <FileText className="h-3.5 w-3.5 text-frf-terracotta" />
            docs/{entry.relativePath}
          </span>
        }
      />

      {/* Core Guide Selector Cards */}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {CORE_GUIDE_DOCS.map((doc) => {
          const active = entry.slug === doc.slug;
          return (
            <Link
              key={doc.slug}
              href={`/admin/guide?doc=${doc.slug}`}
              className={`group rounded-xl border p-3.5 transition ${
                active
                  ? 'border-frf-terracotta bg-frf-cream/70 shadow-2xs ring-1 ring-frf-terracotta/25'
                  : 'border-frf-forest/12 bg-white hover:border-frf-forest/30 hover:bg-frf-cream/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                    active ? 'text-frf-terracotta' : 'text-frf-forest'
                  }`}
                >
                  <CoreIcon slug={doc.slug} />
                  {doc.shortTitle}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                    AUDIENCE_BADGE[doc.audience] ?? ''
                  }`}
                >
                  {doc.audience}
                </span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-frf-forest/70">
                {doc.summary}
              </p>
            </Link>
          );
        })}
      </div>

      {/* Search Across All Guides & Specs */}
      <form
        method="GET"
        action="/admin/guide"
        className="flex flex-col gap-2 rounded-xl border border-frf-forest/12 bg-white p-3 sm:flex-row sm:items-center"
      >
        <input type="hidden" name="doc" value={entry.slug} />
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            name="q"
            defaultValue={searchQuery}
            placeholder="Search guides & glossary (e.g. Batch Code, UTR, FEFO, FSSAI, refund, Shiprocket)..."
            className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="h-9 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
          >
            Search Docs
          </button>
          {searchQuery && (
            <Link
              href={`/admin/guide?doc=${entry.slug}`}
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Clear
            </Link>
          )}
        </div>
      </form>

      {/* Search Results Panel */}
      {searchQuery.length >= 2 && (
        <section className="rounded-xl border border-frf-terracotta/25 bg-frf-cream/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Search Results for &ldquo;{searchQuery}&rdquo; ({searchHits.length})
            </h2>
          </div>
          {searchHits.length === 0 ? (
            <p className="mt-2 text-xs text-frf-forest/70">
              No matching guide sections found. Try a broader term like{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono">batch</code>,{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono">UPI</code>, or{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono">refund</code>.
            </p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {searchHits.slice(0, 8).map((hit) => (
                <Link
                  key={hit.entry.slug}
                  href={`/admin/guide?doc=${hit.entry.slug}`}
                  className="rounded-lg border border-frf-forest/12 bg-white p-3 transition hover:border-frf-terracotta"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-frf-forest">{hit.entry.title}</span>
                    <span className="shrink-0 rounded-full bg-frf-cream px-2 py-0.5 font-mono text-[10px] font-semibold text-frf-terracotta">
                      {hit.matchCount} match{hit.matchCount === 1 ? '' : 'es'}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-frf-forest/70">{hit.snippet}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Main Two-Column Reader: Sticky TOC + Module Index on Left, Rendered Guide on Right */}
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        <aside className="space-y-4 lg:sticky lg:top-20">
          {tocHeadings.length > 0 && (
            <nav
              aria-label="Table of contents"
              className="rounded-xl border border-frf-forest/12 bg-white p-3.5 shadow-2xs"
            >
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-frf-forest/55">
                On This Page
              </p>
              <ul className="space-y-1 text-xs">
                {tocHeadings.map((h) => (
                  <li key={h.id}>
                    <a
                      href={`#${h.id}`}
                      className="block rounded-md px-2 py-1 text-frf-forest/80 transition hover:bg-frf-cream hover:text-frf-forest"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* Collapsible Deep-Dive Module Specs (01–17) */}
          <details
            open={isModuleDoc}
            className="rounded-xl border border-frf-forest/12 bg-white p-3.5 shadow-2xs"
          >
            <summary className="cursor-pointer list-none text-[11px] font-bold uppercase tracking-wider text-frf-forest/70">
              Engineering Module Specs (17)
            </summary>
            <ul className="mt-2.5 max-h-80 space-y-0.5 overflow-y-auto pr-1 text-[11px]">
              {MODULE_GUIDE_DOCS.map((mod) => {
                const active = entry.slug === mod.slug;
                return (
                  <li key={mod.slug}>
                    <Link
                      href={`/admin/guide?doc=${mod.slug}`}
                      className={`block rounded-md px-2 py-1.5 transition ${
                        active
                          ? 'bg-frf-cream font-bold text-frf-terracotta'
                          : 'text-frf-forest/75 hover:bg-frf-cream/55 hover:text-frf-forest'
                      }`}
                    >
                      {mod.shortTitle}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </details>
        </aside>

        <section className="min-w-0 rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs sm:p-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/10 pb-3">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                AUDIENCE_BADGE[entry.audience] ?? ''
              }`}
            >
              {entry.audience}
            </span>
            <span className="text-[11px] text-frf-forest/55">
              Source: <code className="font-mono">docs/{entry.relativePath}</code>
            </span>
          </div>
          <MarkdownRenderer markdown={content} currentEntry={entry} />
        </section>
      </div>
    </div>
  );
}
