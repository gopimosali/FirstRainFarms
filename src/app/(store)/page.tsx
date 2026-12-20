import Image from 'next/image';
import Link from 'next/link';
import { Globe, QrCode, ShieldCheck, Sprout } from 'lucide-react';
import { ProductCard } from '@/components/store/product-card';
import { getAllApprovedProducts } from '@/lib/catalog/queries';

export const revalidate = 300; // ISR storefront refresh

const TRUST_PILLARS = [
  {
    icon: Sprout,
    title: 'Verified Village Producers',
    body: 'Small-batch staples crafted by vetted village farmers under the First Rain Farms quality seal.',
  },
  {
    icon: QrCode,
    title: 'QR Harvest Traceability',
    body: 'Scan any jar to inspect village origin, harvest date, FEFO best-before, and lab purity PDFs.',
  },
  {
    icon: ShieldCheck,
    title: 'Glass-Jar Safe Packing',
    body: 'Hub-consolidated foam protection for fragile jars with a 48-hour photo-claim promise.',
  },
  {
    icon: Globe,
    title: 'Weekly Global Exports',
    body: 'Consolidated every Friday to the US, UK, UAE, Canada & beyond with zero-rated LUT customs docs.',
  },
];

const FEATURED_CATEGORIES = [
  {
    slug: 'ghee-and-oils',
    title: 'Pure Ghee, Cold-Pressed Oils & Spices',
    subtitle: 'A2 Bilona Cow Ghee · Wood-Pressed Groundnut Oil · Salem Heirloom Turmeric',
    banner: '/brand/banners/category-ghee-oils-spices.webp',
    badge: 'Trial Packs Available',
  },
  {
    slug: 'pickles-and-homemade',
    title: 'Millets, Village Pickles & Fresh Produce',
    subtitle: 'Foxtail Millets · Sun-Cured Avakaya Mango Pickle · Local Scheduled Harvests',
    banner: '/brand/banners/category-millets-produce-pickles.webp',
    badge: 'Small-Batch Seasonal',
  },
];

export default async function HomePage() {
  const products = await getAllApprovedProducts();

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-frf-forest/15">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-16">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center rounded-full border border-frf-terracotta/30 bg-frf-terracotta/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
              Direct From Indian Villages
            </span>
            <h1 className="mt-4 font-heading text-4xl font-bold leading-tight text-frf-forest sm:text-5xl">
              Life Grows Here, Naturally.
            </h1>
            <p className="mt-4 max-w-xl font-accent text-base leading-relaxed text-frf-forest/80 sm:text-lg">
              Pure cultured cow ghee, wood-pressed oils, sun-dried spices, heirloom millets, and
              homemade pickles—harvested in small village batches and traceable right down to the
              jar.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/collections/all"
                className="rounded-full bg-frf-forest px-6 py-3 text-sm font-semibold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta"
              >
                Shop Pure Staples
              </Link>
              <Link
                href="/batch/FRF-GHE-2612A"
                className="rounded-full border border-frf-forest/30 bg-white/60 px-6 py-3 text-sm font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
              >
                Inspect Sample QR Batch
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-frf-forest/15 shadow-lg">
              <Image
                src="/brand/banners/hero-banner.webp"
                alt="First Rain Farms village harvest"
                width={1344}
                height={756}
                priority
                className="aspect-video w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Trust Strip */}
      <section className="border-b border-frf-forest/10 bg-frf-cream-dark/50">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          {TRUST_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-frf-forest/10 bg-frf-cream/90 p-5"
              >
                <Icon className="h-6 w-6 text-frf-terracotta" />
                <h2 className="mt-3 font-heading text-base font-bold text-frf-forest">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-frf-forest/75">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Best Sellers / Current Harvests Grid */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-frf-terracotta">
              Fresh Village Harvests
            </p>
            <h2 className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Best-Selling Pantry Staples
            </h2>
          </div>
          <Link
            href="/collections/all"
            className="text-sm font-semibold text-frf-terracotta hover:text-frf-forest"
          >
            View all harvests →
          </Link>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Featured Categories */}
      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2">
          {FEATURED_CATEGORIES.map((cat) => (
            <Link
              key={cat.title}
              href={`/collections/${cat.slug}`}
              className="group overflow-hidden rounded-2xl border border-frf-forest/15 bg-white/70 shadow-sm"
            >
              <div className="relative overflow-hidden">
                <Image
                  src={cat.banner}
                  alt={cat.title}
                  width={1344}
                  height={756}
                  className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <span className="absolute left-4 top-4 rounded-full bg-frf-forest/90 px-3 py-1 text-xs font-medium text-frf-cream">
                  {cat.badge}
                </span>
              </div>
              <div className="p-6">
                <h3 className="font-heading text-xl font-bold text-frf-forest group-hover:text-frf-terracotta">
                  {cat.title}
                </h3>
                <p className="mt-2 text-sm text-frf-forest/75">{cat.subtitle}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Village Origin & QR Traceability Banner */}
      <section id="our-villages" className="border-t border-frf-forest/15 bg-frf-cream-dark/40">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-frf-forest/15 shadow-md">
              <Image
                src="/brand/banners/about-us-banner.webp"
                alt="Village farmland origin story"
                width={1344}
                height={756}
                className="aspect-video w-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-5">
            <Image
              src="/brand/logos/logo-circular-icon.webp"
              alt="First Rain Farms emblem"
              width={72}
              height={72}
              className="h-16 w-16"
            />
            <h2 className="mt-4 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Every Jar Tells Its Village Story
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
              Each batch receives a unique QR code (e.g. <code>FRF-TUR-2612A</code>) linking
              directly to harvest date, village producer story, FSSAI registration, and lab purity
              certificates.
            </p>
            <Link
              href="/batch/FRF-TUR-2612A"
              className="mt-5 inline-flex rounded-full bg-frf-forest px-5 py-2.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Open Live QR Batch Page →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
