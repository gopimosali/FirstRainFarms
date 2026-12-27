import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { ArrowRight, MapPin, Sprout } from 'lucide-react';
import { sanitizeProductSlug } from '@/lib/brand/harvest-share';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

interface SharedProductCard {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  village: string;
  state: string;
  imageUrl: string | null;
  minPricePaise: number | null;
}

function parseSharedSlugs(sp: { p?: string; more?: string }): {
  primarySlug: string | null;
  moreSlugs: string[];
  allSlugs: string[];
} {
  const primarySlug = sanitizeProductSlug(sp.p);
  const moreSlugs = (sp.more ?? '')
    .split(',')
    .map((s) => sanitizeProductSlug(s))
    .filter((s): s is string => Boolean(s && s !== primarySlug))
    .slice(0, 2);
  const allSlugs = primarySlug ? [primarySlug, ...moreSlugs] : moreSlugs;
  return { primarySlug, moreSlugs, allSlugs };
}

async function loadSharedProducts(slugs: string[]): Promise<SharedProductCard[]> {
  if (slugs.length === 0 || !process.env.DATABASE_URL) return [];

  const db = getDb();
  const rows = await db
    .select({
      id: schema.products.id,
      slug: schema.products.slug,
      title: schema.products.title,
      subtitle: schema.products.subtitle,
      village: schema.products.villageOrigin,
      state: schema.products.stateOrigin,
      imageUrlsJson: schema.products.imageUrlsJson,
    })
    .from(schema.products)
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .where(
      and(
        inArray(schema.products.slug, slugs),
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
      ),
    );

  if (rows.length === 0) return [];

  const productIds = rows.map((r) => r.id);
  const variants = await db
    .select({
      productId: schema.productVariants.productId,
      salePricePaise: schema.productVariants.salePricePaise,
    })
    .from(schema.productVariants)
    .where(
      and(
        inArray(schema.productVariants.productId, productIds),
        eq(schema.productVariants.isActive, true),
      ),
    )
    .orderBy(asc(schema.productVariants.salePricePaise));

  const minPriceByProduct = new Map<string, number>();
  for (const v of variants) {
    if (!minPriceByProduct.has(v.productId)) {
      minPriceByProduct.set(v.productId, v.salePricePaise);
    }
  }

  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return slugs
    .map((s) => bySlug.get(s))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      subtitle: r.subtitle ?? '',
      village: r.village,
      state: r.state,
      imageUrl: Array.isArray(r.imageUrlsJson) ? (r.imageUrlsJson[0] ?? null) : null,
      minPricePaise: minPriceByProduct.get(r.id) ?? null,
    }));
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; more?: string; total?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const { primarySlug, moreSlugs, allSlugs } = parseSharedSlugs(sp);
  const products = await loadSharedProducts(allSlugs);

  const primary = products[0];
  const companions = products.slice(1, 3);

  const ogParams = new URLSearchParams();
  if (primarySlug) ogParams.set('p', primarySlug);
  if (moreSlugs.length > 0) ogParams.set('more', moreSlugs.join(','));
  if (sp.total && /^\d{1,2}$/.test(sp.total)) ogParams.set('total', sp.total);

  const ogUrl = `/api/og/harvest-share${ogParams.toString() ? `?${ogParams.toString()}` : ''}`;

  const title = primary
    ? companions.length > 0
      ? `${primary.title} & ${companions.map((c) => c.title).join(', ')} — Village Harvest Basket`
      : `${primary.title} from ${primary.village}`
    : 'Shared Village Harvest Basket';

  const description = primary
    ? `Direct-from-village Indian foods from ${primary.village}, ${primary.state} and partner villages on First Rain Farms. Life Grows Here, Naturally.`
    : 'Direct-from-village Indian foods crafted by verified village farmers on First Rain Farms.';

  return {
    title,
    description,
    robots: { index: false, follow: true },
    openGraph: {
      type: 'website',
      siteName: 'First Rain Farms',
      title: `${title} | First Rain Farms`,
      description,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          type: 'image/jpeg',
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | First Rain Farms`,
      description,
      images: [ogUrl],
    },
  };
}

export default async function HarvestSharePage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; more?: string; total?: string }>;
}) {
  const sp = await searchParams;
  const { allSlugs } = parseSharedSlugs(sp);
  const products = await loadSharedProducts(allSlugs);

  const primary = products[0] ?? null;
  const companions = products.slice(1, 3);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Editorial Warm Header */}
      <div className="text-center">
        <p className="inline-flex items-center gap-1.5 rounded-full border border-frf-terracotta/25 bg-frf-terracotta/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-frf-terracotta">
          <Sprout className="h-3.5 w-3.5" />
          Shared by a First Rain Farms Family
        </p>
        <h1 className="mt-3 font-heading text-2xl font-bold leading-tight text-frf-forest sm:text-4xl">
          {primary
            ? `Direct-from-Village Harvests from ${primary.village}`
            : 'Small-Batch Indian Village Harvests'}
        </h1>
        <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-frf-forest/75">
          Every real food belongs to a season, a living soil, and a family who knows its craft by
          heart. First Rain Farms brings you closer to the source — connecting Indian village
          farming families directly with homes that cherish honest, natural food.
        </p>
      </div>

      {primary ? (
        <div className="mt-8 space-y-6">
          {/* Primary Highest-Value Harvest Card */}
          <div className="frf-paper-card overflow-hidden rounded-3xl">
            <div className="grid sm:grid-cols-12">
              <div className="relative aspect-[4/3] bg-frf-cream sm:col-span-5 sm:aspect-auto sm:min-h-[300px]">
                {primary.imageUrl ? (
                  <Image
                    src={primary.imageUrl}
                    alt={primary.title}
                    fill
                    priority
                    sizes="(max-width: 640px) 100vw, 42vw"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-frf-forest/40">
                    <Sprout className="h-12 w-12" />
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between p-5 sm:col-span-7 sm:p-7">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-frf-forest/8 px-3 py-1 text-[11px] font-semibold text-frf-forest">
                    <MapPin className="h-3 w-3 text-frf-terracotta" />
                    {primary.village}, {primary.state}
                  </span>
                  <h2 className="mt-3 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                    {primary.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
                    {primary.subtitle}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-frf-forest/10 pt-4">
                  {primary.minPricePaise != null && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/55">
                        Starting from
                      </p>
                      <p className="font-heading text-2xl font-bold text-frf-forest">
                        {formatInrFromPaise(primary.minPricePaise)}
                      </p>
                    </div>
                  )}
                  <Link
                    href={`/products/${primary.slug}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                  >
                    Explore This Harvest
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Companion Products from the Shared Basket */}
          {companions.length > 0 && (
            <section>
              <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-frf-terracotta">
                Also Shared From This Village Basket
              </h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {companions.map((item) => (
                  <Link
                    key={item.id}
                    href={`/products/${item.slug}`}
                    className="frf-paper-card group flex items-center gap-4 rounded-2xl p-4 transition-shadow hover:shadow-md"
                  >
                    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-frf-cream">
                      {item.imageUrl ? (
                        <Image
                          src={item.imageUrl}
                          alt={item.title}
                          fill
                          sizes="80px"
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-frf-forest/35">
                          <Sprout className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-frf-terracotta">
                        {item.village}, {item.state}
                      </p>
                      <p className="mt-0.5 truncate font-heading text-base font-bold text-frf-forest group-hover:text-frf-terracotta">
                        {item.title}
                      </p>
                      {item.minPricePaise != null && (
                        <p className="mt-1 font-mono text-xs font-semibold text-frf-forest/80">
                          From {formatInrFromPaise(item.minPricePaise)}
                        </p>
                      )}
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-frf-forest/45 transition-transform group-hover:translate-x-0.5 group-hover:text-frf-terracotta" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : null}

      {/* Storefront Discovery CTA */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/shop"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
        >
          Browse All Village Harvests
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/our-villages"
          className="inline-flex min-h-11 items-center rounded-full border border-frf-forest/20 bg-white px-5 text-sm font-semibold text-frf-forest hover:border-frf-terracotta"
        >
          Meet Our Partner Villages
        </Link>
      </div>
    </div>
  );
}
