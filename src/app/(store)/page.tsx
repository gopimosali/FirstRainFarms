import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, QrCode, ShieldCheck, Sprout, Star } from 'lucide-react';
import { ExportCountdownBand } from '@/components/store/export-countdown-band';
import { HarvestTracePreview } from '@/components/store/harvest-trace-preview';
import { ProductCard } from '@/components/store/product-card';
import { getAllApprovedProducts } from '@/lib/catalog/queries';

export const revalidate = 300; // ISR storefront refresh

const MARQUEE_ITEMS = [
  'Hand-Churned A2 Bilona Ghee',
  '100% QR Batch Traceable',
  'Wood-Pressed Under 42°C',
  'Direct From Verified Indian Villages',
  'Weekly Friday Global Dispatch',
  '48-Hour Freshness & Safe-Delivery Promise',
];

const QUICK_CATEGORIES = [
  {
    slug: 'ghee-and-oils',
    name: 'A2 Ghee & Oils',
    tag: 'Bilona & Ghani',
    image: '/brand/products/a2-cow-ghee.webp',
  },
  {
    slug: 'spices-and-masalas',
    name: 'Heirloom Spices',
    tag: 'High-Curcumin',
    image: '/brand/products/salem-turmeric.webp',
  },
  {
    slug: 'pickles-and-homemade',
    name: 'Village Pickles',
    tag: 'Sun-Cured',
    image: '/brand/products/avakaya-pickle.webp',
  },
  {
    slug: 'grains-and-millets',
    name: 'Rain-Fed Millets',
    tag: 'Unpolished',
    image: '/brand/products/foxtail-millets.webp',
  },
  {
    slug: 'ghee-and-oils',
    name: 'Cold-Pressed Oils',
    tag: 'Marachekku',
    image: '/brand/products/groundnut-oil.webp',
  },
];

const FAMILY_REVIEWS = [
  {
    quote:
      'The aroma of the Tenali A2 Bilona ghee took me straight back to my grandmother’s kitchen. Scanning the QR code on the lid and seeing the exact harvest date gave me complete trust.',
    author: 'Ananya Reddy',
    city: 'Hyderabad · Verified Purchase',
    item: 'A2 Bilona Cow Ghee (500ml)',
  },
  {
    quote:
      'Ordered the Friday consolidated box to New Jersey — export tins arrived completely leak-free in 8 days with customs already cleared smoothly.',
    author: 'Karthik Subramanian',
    city: 'Edison, NJ · Weekly Export Buyer',
    item: 'Ghee Tin + Salem Turmeric',
  },
  {
    quote:
      'The Duggirala turmeric stains a deep warm gold with just a pinch. You can immediately smell the difference compared to supermarket packs.',
    author: 'Meera Nair',
    city: 'Bengaluru · Verified Purchase',
    item: 'Salem Heirloom Turmeric (250g)',
  },
];

export default async function HomePage() {
  const products = await getAllApprovedProducts();

  return (
    <div className="overflow-x-clip">
      {/* 1. FULL-BLEED CINEMATIC MOBILE-FIRST HERO */}
      <section className="relative flex min-h-[76svh] items-end overflow-hidden bg-frf-forest-deep sm:min-h-[80vh] lg:items-center">
        <Image
          src="/brand/banners/hero-banner.webp"
          alt="First Rain Farms village harvest on sunlit teakwood veranda"
          fill
          priority
          sizes="100vw"
          className="object-cover object-[68%_center] sm:object-center"
        />
        {/* Layered warm forest scrim for crisp readability on mobile & desktop */}
        <div className="absolute inset-0 bg-gradient-to-t from-frf-forest-deep/95 via-frf-forest-deep/55 to-frf-forest-deep/20 lg:bg-gradient-to-r lg:from-frf-forest-deep/92 lg:via-frf-forest-deep/60 lg:to-transparent" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-10 pt-24 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-xl">
            <p className="frf-ornament text-[11px] font-semibold uppercase tracking-[0.22em] text-frf-ochre">
              December Small-Batch Harvest
            </p>
            <h1 className="mt-3 font-heading text-4xl font-bold leading-[1.12] tracking-tight text-frf-cream sm:text-5xl lg:text-6xl">
              Life Grows Here,{' '}
              <span className="font-accent font-normal italic text-frf-ochre">Naturally.</span>
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-frf-cream/85 sm:text-base">
              Hand-churned A2 Bilona cow ghee, wood-pressed village oils, sun-dried heirloom
              spices, and sun-cured pickles—sourced directly from vetted Indian farmers with a
              scannable QR harvest certificate on every pack.
            </p>

            {/* Thumb-Zone Mobile CTAs */}
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/collections/all"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-frf-ochre px-7 text-sm font-bold text-frf-forest shadow-lg transition-colors hover:bg-frf-cream"
              >
                Explore This Harvest
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/batch/FRF-GHE-2612A"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-frf-cream/35 bg-frf-forest-deep/45 px-6 text-sm font-semibold text-frf-cream backdrop-blur-sm transition-colors hover:border-frf-ochre hover:text-frf-ochre"
              >
                <QrCode className="h-4 w-4 text-frf-ochre" />
                Trace a Harvest Batch
              </Link>
            </div>

            {/* Compact Craft Metrics */}
            <div className="mt-8 grid grid-cols-3 gap-4 border-t border-frf-cream/20 pt-5 text-frf-cream">
              <div>
                <p className="font-heading text-lg font-bold text-frf-ochre sm:text-xl">100%</p>
                <p className="text-[11px] text-frf-cream/75">QR Batch Traceable</p>
              </div>
              <div>
                <p className="font-heading text-lg font-bold text-frf-ochre sm:text-xl">FEFO</p>
                <p className="text-[11px] text-frf-cream/75">Freshness Guaranteed</p>
              </div>
              <div>
                <p className="font-heading text-lg font-bold text-frf-ochre sm:text-xl">Friday</p>
                <p className="text-[11px] text-frf-cream/75">Weekly Global Flight</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SCROLLING HERITAGE MARQUEE RIBBON */}
      <div className="overflow-hidden border-b border-frf-ochre/25 bg-frf-forest py-3 text-xs font-medium tracking-widest text-frf-cream/90 uppercase">
        <div className="frf-marquee-track gap-8 pr-8">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((text, idx) => (
            <span key={`${text}-${idx}`} className="inline-flex items-center gap-8 whitespace-nowrap">
              <span>{text}</span>
              <span className="h-1.5 w-1.5 rounded-full bg-frf-ochre" />
            </span>
          ))}
        </div>
      </div>

      {/* 3. MOBILE-FIRST HORIZONTAL SWIPE CATEGORY STRIP */}
      <section className="mx-auto max-w-7xl px-4 pb-6 pt-12 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
              Shop By Craft
            </p>
            <h2 className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              From Five Heritage Village Pantries
            </h2>
          </div>
          <Link
            href="/collections/all"
            className="hidden text-xs font-bold uppercase tracking-wider text-frf-terracotta hover:text-frf-forest sm:inline-flex sm:items-center sm:gap-1"
          >
            All Categories <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="no-scrollbar -mx-4 mt-6 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0">
          {QUICK_CATEGORIES.map((cat) => (
            <Link
              key={cat.name}
              href={`/collections/${cat.slug}`}
              className="group relative w-[42vw] shrink-0 snap-start overflow-hidden rounded-2xl border border-frf-forest/15 bg-frf-forest-deep sm:w-auto"
            >
              <div className="relative aspect-[3/4]">
                <Image
                  src={cat.image}
                  alt={cat.name}
                  fill
                  sizes="(max-width: 640px) 42vw, 19vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-frf-forest-deep/90 via-frf-forest-deep/20 to-transparent" />
                <div className="absolute inset-x-3 bottom-3 text-frf-cream">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-frf-ochre">
                    {cat.tag}
                  </p>
                  <p className="mt-0.5 font-heading text-sm font-bold leading-tight">{cat.name}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. BEST-SELLING ARTISAN HARVESTS (4:5 PORTRAIT CARDS WITH INLINE VARIANT PILLS) */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
              Small-Batch Flagships
            </p>
            <h2 className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Freshly Packed This Month
            </h2>
          </div>
          <Link
            href="/collections/all?is_trial_size=true"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta hover:text-frf-forest"
          >
            Start with Trial Packs <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* 5. INTERACTIVE QR BATCH TRACEABILITY SECTION */}
      <section className="border-y border-frf-forest/12 bg-frf-cream-dark/45 py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
                Radical Village Transparency
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold leading-snug text-frf-forest sm:text-4xl">
                Every Single Pack Carries Its Own Harvest Ledger.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-frf-forest/80 sm:text-base">
                No anonymous warehouse blends. Scan the printed QR seal on any First Rain Farms
                pack to see the exact village, harvest date, packing date, FSSAI license, and FEFO
                expiry before you open it.
              </p>
              <div className="mt-6 space-y-3 text-sm text-frf-forest/85">
                <p className="flex items-center gap-2.5">
                  <Sprout className="h-4.5 w-4.5 shrink-0 text-frf-terracotta" />
                  Verified village producers operating under First Rain quality standards
                </p>
                <p className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-frf-terracotta" />
                  Zero auto-restock on returned food · 48-hour freshness &amp; safe-delivery promise
                </p>
              </div>
            </div>

            <div className="lg:col-span-7">
              <HarvestTracePreview />
            </div>
          </div>
        </div>
      </section>

      {/* 6. DEEP FOREST WEEKLY CONSOLIDATED GLOBAL EXPORT BAND */}
      <ExportCountdownBand />

      {/* 7. VILLAGE STORY + VERIFIED FAMILY REVIEWS */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        {/* Village Panoramic Feature */}
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-3xl border border-frf-forest/15 shadow-md">
              <Image
                src="/brand/banners/about-us-banner.webp"
                alt="Sunlit Indian village farmland where First Rain Farms harvests grow"
                width={1344}
                height={756}
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-5">
            <Image
              src="/brand/logos/logo-primary-stacked.webp"
              alt="First Rain Farms emblem"
              width={180}
              height={180}
              className="h-28 w-auto"
            />
            <h2 className="mt-4 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Pure Harvests, Fair Village Livelihoods
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
              We partner directly with small village cooperatives across Andhra Pradesh, Tamil
              Nadu, and Karnataka—eliminating multi-layer mandi middlemen so farmers earn fairly
              and your family eats food as honest as the first monsoon rain.
            </p>
          </div>
        </div>

        {/* Verified Reviews */}
        <div className="mt-14">
          <div className="text-center">
            <p className="frf-ornament text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
              Verified Family Kitchens
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Trusted Across India &amp; Abroad
            </h2>
          </div>

          <div className="no-scrollbar -mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
            {FAMILY_REVIEWS.map((r) => (
              <figure
                key={r.author}
                className="frf-paper-card flex w-[82vw] shrink-0 snap-center flex-col justify-between rounded-3xl p-6 md:w-auto"
              >
                <div>
                  <div className="flex gap-1 text-frf-ochre">
                    {[0, 1, 2, 3, 4].map((n) => (
                      <Star key={n} className="h-4 w-4 fill-current" />
                    ))}
                  </div>
                  <blockquote className="mt-4 font-accent text-sm leading-relaxed text-frf-forest/90">
                    &ldquo;{r.quote}&rdquo;
                  </blockquote>
                </div>
                <figcaption className="mt-5 border-t border-frf-forest/10 pt-3.5">
                  <p className="text-sm font-bold text-frf-forest">{r.author}</p>
                  <p className="text-[11px] text-frf-sage">{r.city}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-frf-terracotta">{r.item}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
