import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Calendar, CloudRain, Sun, ThermometerSnowflake } from 'lucide-react';
import { ProductCard } from '@/components/store/product-card';
import { getAllApprovedProducts } from '@/lib/catalog/queries';
import {
  evaluateSeasonalWindow,
  getActiveIndianSeason,
  type IndianHarvestSeasonId,
} from '@/lib/catalog/seasonal';
import { getTodayIstIso } from '@/lib/time/ist';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Seasonal Village Harvests',
  description:
    'Discover what is freshly harvested across Indian villages this season—summer orchard mangoes, winter Bilona cow ghee, sun-dried turmeric, rain-fed millets, and seasonal pickles.',
};

const HARVEST_CALENDAR: Array<{
  id: IndianHarvestSeasonId;
  season: string;
  months: string;
  icon: typeof Sun;
  title: string;
  description: string;
  ctaHref: string;
  ctaLabel: string;
}> = [
  {
    id: 'winter',
    season: 'Winter Harvest',
    months: 'Nov – Feb',
    icon: ThermometerSnowflake,
    title: 'Fresh Bilona Ghee, New Turmeric & Rain-Fed Millets',
    description:
      'Cool village mornings bring rich cultured cow ghee alongside freshly cured single-origin turmeric and newly harvested unpolished millets.',
    ctaHref: '/collections/all?sort_by=newest',
    ctaLabel: 'Shop Winter Batches',
  },
  {
    id: 'summer',
    season: 'Summer Harvest',
    months: 'Mar – Jun',
    icon: Sun,
    title: 'Orchard Banganapalle Mangoes & Sun-Cured Pickles',
    description:
      'Village orchard mangoes hand-picked at natural maturity alongside raw mango pickles sun-cured with cold-pressed sesame oil and Guntur chilli.',
    ctaHref: '/collections/fresh-farm-produce',
    ctaLabel: 'Explore Farm Produce',
  },
  {
    id: 'monsoon',
    season: 'Monsoon Harvest',
    months: 'Jul – Oct',
    icon: CloudRain,
    title: 'Cold-Pressed Groundnut Oils & Fresh Village Spices',
    description:
      'First-rain groundnut harvests slow-pressed on wooden marachekku mills at low temperatures to lock in natural nutty aroma and nutrients.',
    ctaHref: '/collections/cold-pressed-oils',
    ctaLabel: 'Explore Oils',
  },
];

export default async function SeasonalPage() {
  const todayIst = getTodayIstIso();
  const activeSeasonId = getActiveIndianSeason(todayIst);
  const products = await getAllApprovedProducts();

  const evaluated = products.map((product) => ({
    product,
    seasonal: evaluateSeasonalWindow(product, todayIst),
  }));

  const inSeasonProducts = evaluated
    .filter((entry) => entry.seasonal.status === 'IN_SEASON')
    .map((entry) => entry.product);

  const upcomingSeasonalProducts = evaluated
    .filter((entry) => entry.seasonal.status === 'UPCOMING')
    .sort((a, b) =>
      (a.product.seasonStartsOn ?? '').localeCompare(b.product.seasonStartsOn ?? ''),
    )
    .map((entry) => entry.product);

  const yearRoundProducts = evaluated
    .filter((entry) => entry.seasonal.status === 'YEAR_ROUND')
    .map((entry) => entry.product);

  const endedSeasonalProducts = evaluated
    .filter((entry) => entry.seasonal.status === 'ENDED')
    .map((entry) => entry.product);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      {/* Header */}
      <div className="rounded-3xl bg-frf-forest px-6 py-10 text-frf-cream sm:px-10 sm:py-12">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-frf-ochre">
          <Calendar className="h-3.5 w-3.5" />
          Fresh Village Calendar
        </p>
        <h1 className="mt-3 font-heading text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
          Eat With the Village Seasons
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-frf-cream/85 sm:text-base">
          Real village food is not made in a factory year-round. Every seasonal harvest opens only
          during its natural Indian window — packed fresh with its honest village origin and
          harvest date.
        </p>
      </div>

      {/* 3-Season Village Calendar */}
      <section className="mt-10 grid gap-5 md:grid-cols-3">
        {HARVEST_CALENDAR.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeSeasonId;
          return (
            <div
              key={item.season}
              className={`frf-paper-card flex flex-col justify-between rounded-3xl p-6 ${
                isActive ? 'ring-2 ring-frf-terracotta/50' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                    <Icon className="h-4 w-4" />
                    {item.season}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isActive
                        ? 'bg-frf-forest text-frf-ochre'
                        : 'bg-frf-forest/10 text-frf-forest/75'
                    }`}
                  >
                    {isActive ? `In Season · ${item.months}` : item.months}
                  </span>
                </div>
                <h2 className="mt-3 font-heading text-lg font-bold text-frf-forest">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
                  {item.description}
                </p>
              </div>
              <Link
                href={item.ctaHref}
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-frf-forest hover:text-frf-terracotta"
              >
                {item.ctaLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}
      </section>

      {/* Active Limited-Window Seasonal Harvests */}
      {inSeasonProducts.length > 0 && (
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
                Limited Window · Open Now
              </p>
              <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                In-Season Village Harvests
              </h2>
            </div>
          </div>

          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {inSeasonProducts.map((product) => (
              <ProductCard key={product.id} product={product} interestSource="seasonal_page" />
            ))}
          </div>
        </section>
      )}

      {/* Upcoming Seasonal Harvests (Preview Story Before Window Opens) */}
      {upcomingSeasonalProducts.length > 0 && (
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
                Growing in the Villages
              </p>
              <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                Upcoming Seasonal Harvests
              </h2>
              <p className="mt-1 text-sm text-frf-forest/70">
                Explore the village orchard story ahead of harvest and click{' '}
                <strong className="font-semibold text-frf-forest">Show Interest</strong> with your
                full name and email — we&apos;ll write to you the moment ordering opens.
              </p>
            </div>
          </div>

          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingSeasonalProducts.map((product) => (
              <ProductCard key={product.id} product={product} interestSource="seasonal_page" />
            ))}
          </div>
        </section>
      )}

      {/* Live Year-Round Village Harvests */}
      {yearRoundProducts.length > 0 && (
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
                Now Packing
              </p>
              <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                Fresh Batches Available Today
              </h2>
            </div>
            <Link
              href="/collections/all"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-frf-forest underline underline-offset-4 hover:text-frf-terracotta"
            >
              View all harvests
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {yearRoundProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Closed Seasonal Harvests (Returning Next Year) */}
      {endedSeasonalProducts.length > 0 && (
        <section className="mt-14">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-sage">
              Resting Until Next Harvest
            </p>
            <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Returning Next Season
            </h2>
            <p className="mt-1 text-sm text-frf-forest/70">
              Leave your full name and email on any resting harvest to be notified first when our
              partner villages open next season&apos;s batch.
            </p>
          </div>

          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {endedSeasonalProducts.map((product) => (
              <ProductCard key={product.id} product={product} interestSource="seasonal_page" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
