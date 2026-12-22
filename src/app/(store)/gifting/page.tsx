import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Gift, Globe, HeartHandshake, PackageCheck, Sparkles } from 'lucide-react';
import { ProductCard } from '@/components/store/product-card';
import { queryCatalogProducts } from '@/lib/catalog/queries';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Combos, Trial Packs & Village Gifting',
  description:
    'Start with small-pack trials, send price-hidden family gift boxes across India, or ship NRI taste-of-home care boxes every Friday.',
};

const CURATED_BOX_IDEAS = [
  {
    badge: 'Best for First-Time Buyers',
    title: 'Village First-Taste Starter',
    description:
      'Try small packs of our hand-churned A2 Cow Ghee and sun-dried Duggirala Turmeric before ordering full family sizes.',
    href: '/collections/all?is_trial_size=true',
    cta: 'Shop Trial Packs',
    icon: Sparkles,
  },
  {
    badge: 'Price-Hidden Invoice',
    title: 'Festival & Family Gift Hampers',
    description:
      'Toggle Gift Mode in your cart to hide prices on the printed bill and include a hand-illustrated First Rain Farms thank-you card.',
    href: '/collections/all',
    cta: 'Build a Gift Cart',
    icon: Gift,
  },
  {
    badge: 'Friday Worldwide Dispatch',
    title: 'NRI Taste-of-Home Box',
    description:
      'Leak-proof export tins and pouches packed together for families in the USA, UK, Canada, UAE, Singapore, and Australia.',
    href: '/collections/all?shipping_type=intl_export',
    cta: 'Shop Export-Ready Packs',
    icon: Globe,
  },
];

export default async function GiftingPage() {
  const trialProducts = await queryCatalogProducts({
    category_slug: 'all',
    is_trial_size: true,
    sort_by: 'featured',
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      {/* Editorial Header */}
      <div className="rounded-3xl bg-frf-forest px-6 py-10 text-frf-cream sm:px-10 sm:py-12">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-frf-ochre">
          <Gift className="h-3.5 w-3.5" />
          Combos, Trials &amp; Gifting
        </p>
        <h1 className="mt-3 font-heading text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
          Share Pure Village Food With People You Love
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-frf-cream/85 sm:text-base">
          Whether you want to taste First Rain Farms for the first time with a small trial pack,
          send a thoughtful festival hamper within India, or ship a care box to family abroad—every
          box is packed safely with a QR origin card inside.
        </p>
      </div>

      {/* 3 Curated Gifting Paths */}
      <section className="mt-10 grid gap-5 md:grid-cols-3">
        {CURATED_BOX_IDEAS.map((idea) => {
          const Icon = idea.icon;
          return (
            <div
              key={idea.title}
              className="frf-paper-card flex flex-col justify-between rounded-3xl p-6"
            >
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-frf-forest/8 px-3 py-1 text-[11px] font-semibold text-frf-terracotta">
                  <Icon className="h-3.5 w-3.5" />
                  {idea.badge}
                </span>
                <h2 className="mt-3.5 font-heading text-xl font-bold text-frf-forest">
                  {idea.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
                  {idea.description}
                </p>
              </div>
              <Link
                href={idea.href}
                className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
              >
                {idea.cta}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}
      </section>

      {/* Gift Mode Promise Strip */}
      <div className="mt-10 grid gap-4 rounded-3xl border border-frf-forest/15 bg-frf-cream-dark/50 p-6 sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <PackageCheck className="mt-0.5 h-5 w-5 shrink-0 text-frf-terracotta" />
          <div>
            <p className="text-sm font-bold text-frf-forest">Built-In Gift Mode in Cart</p>
            <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
              Turn on Gift Mode in your cart drawer so the printed packing slip inside the box hides
              all prices and includes a warm note.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0 text-frf-terracotta" />
          <div>
            <p className="text-sm font-bold text-frf-forest">Weddings &amp; Corporate Hampers</p>
            <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
              Need 25+ custom-packed village food boxes for a wedding or office celebration? Reach
              us directly at{' '}
              <a
                href="mailto:care@firstrainfarms.com"
                className="font-semibold text-frf-terracotta hover:underline"
              >
                care@firstrainfarms.com
              </a>
              .
            </p>
          </div>
        </div>
      </div>

      {/* Trial Packs Grid */}
      <section className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
              Start Small
            </p>
            <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Packs With Trial Sizes Available
            </h2>
          </div>
          <Link
            href="/collections/all"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-frf-forest underline underline-offset-4 hover:text-frf-terracotta"
          >
            Browse full pantry
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {trialProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
    </div>
  );
}
