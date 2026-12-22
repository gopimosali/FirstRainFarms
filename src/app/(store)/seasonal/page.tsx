import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Calendar, CloudRain, Sun, ThermometerSnowflake } from 'lucide-react';
import { ProductCard } from '@/components/store/product-card';
import { getAllApprovedProducts } from '@/lib/catalog/queries';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Seasonal Village Harvests',
  description:
    'Discover what is freshly harvested across Indian villages this month—winter Bilona cow ghee, sun-dried turmeric, rain-fed millets, and seasonal pickles.',
};

const HARVEST_CALENDAR = [
  {
    season: 'Winter Harvest',
    months: 'Nov – Feb',
    active: true,
    icon: ThermometerSnowflake,
    title: 'Fresh Bilona Ghee, New Turmeric & Rain-Fed Millets',
    description:
      'Cool village mornings produce rich A2 curd for hand-churned ghee alongside freshly cured Duggirala turmeric and newly harvested unpolished millets.',
    ctaHref: '/collections/all?sort_by=newest',
    ctaLabel: 'Shop Winter Batches',
  },
  {
    season: 'Summer Harvest',
    months: 'Mar – Jun',
    active: false,
    icon: Sun,
    title: 'Sun-Cured Avakaya Pickles & Orchard Mangoes',
    description:
      'Raw Jelalu mangoes hand-cut and sun-cured with cold-pressed sesame oil, farm-grown mustard, and Guntur chilli in traditional ceramic jars.',
    ctaHref: '/collections/pickles-and-chutneys',
    ctaLabel: 'Explore Pickles',
  },
  {
    season: 'Monsoon Harvest',
    months: 'Jul – Oct',
    active: false,
    icon: CloudRain,
    title: 'Cold-Pressed Groundnut Oils & Fresh Village Spices',
    description:
      'First-rain groundnut harvests slow-pressed on wooden marachekku mills at low temperatures to lock in natural nutty aroma and nutrients.',
    ctaHref: '/collections/ghee-and-dairy',
    ctaLabel: 'Explore Oils',
  },
];

export default async function SeasonalPage() {
  const products = await getAllApprovedProducts();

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
          Real village food is not made in a factory year-round. Every harvest follows the Indian
          rain and sun—packed in small batches with the exact harvest month printed on every QR
          label.
        </p>
      </div>

      {/* 3-Season Village Calendar */}
      <section className="mt-10 grid gap-5 md:grid-cols-3">
        {HARVEST_CALENDAR.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.season}
              className={`frf-paper-card flex flex-col justify-between rounded-3xl p-6 ${
                item.active ? 'ring-2 ring-frf-terracotta/50' : ''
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
                      item.active
                        ? 'bg-frf-forest text-frf-ochre'
                        : 'bg-frf-forest/10 text-frf-forest/75'
                    }`}
                  >
                    {item.active ? `In Season · ${item.months}` : item.months}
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

      {/* Live Fresh-This-Month Batches */}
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
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
    </div>
  );
}
