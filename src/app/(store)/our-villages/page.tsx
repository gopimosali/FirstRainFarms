import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, MapPin, QrCode, ShieldCheck, Sprout } from 'lucide-react';

export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Our Villages & Farmer Partners',
  description:
    'Meet the Indian village clusters behind First Rain Farms—direct-from-farmer sourcing across Andhra Pradesh, Tamil Nadu, and Karnataka with zero middlemen.',
};

const VILLAGE_CLUSTERS = [
  {
    village: 'Tenali, Andhra Pradesh',
    specialty: 'Hand-Churned A2 Bilona Cow Ghee',
    story:
      'Small family dairy households raising free-grazing indigenous cows, slowly churning cultured curd in the early morning.',
  },
  {
    village: 'Duggirala & Salem',
    specialty: 'Sun-Dried High-Curcumin Turmeric',
    story:
      'Single-origin heirloom turmeric rhizomes boiled, sun-cured on clean mats, and stone-ground without added colour or starch.',
  },
  {
    village: 'Rajahmundry, Andhra Pradesh',
    specialty: 'Sun-Cured Traditional Avakaya Pickles',
    story:
      'Women-led village kitchens preparing authentic summer pickles using fresh raw mangoes, cold-pressed oil, and zero artificial preservatives.',
  },
  {
    village: 'Chitradurga, Karnataka',
    specialty: 'Cold-Pressed Oils & Rain-Fed Millets',
    story:
      'Dryland farmers growing hardy, unpolished foxtail millets and groundnuts pressed slowly on wooden ghani mills.',
  },
];

export default function OurVillagesPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      {/* Panoramic Village Hero */}
      <div className="overflow-hidden rounded-3xl border border-frf-forest/15 bg-frf-forest text-frf-cream shadow-lg">
        <div className="relative aspect-[16/9] max-h-[420px] w-full">
          <Image
            src="/brand/banners/about-us-banner.webp"
            alt="Sunlit Indian village farmland where First Rain Farms partners grow food naturally"
            fill
            priority
            quality={92}
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-frf-forest-deep/90 via-frf-forest-deep/35 to-transparent" />
          <div className="absolute inset-x-6 bottom-6 sm:inset-x-10 sm:bottom-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-ochre">
              Life Grows Here, Naturally.
            </p>
            <h1 className="mt-2 font-heading text-3xl font-bold sm:text-4xl lg:text-5xl">
              Direct From Indian Villages, Without Middlemen
            </h1>
          </div>
        </div>
      </div>

      {/* Our Promise */}
      <section className="mt-10 grid gap-6 lg:grid-cols-3">
        <div className="frf-paper-card rounded-3xl p-6">
          <Sprout className="h-6 w-6 text-frf-terracotta" />
          <h2 className="mt-3 font-heading text-lg font-bold text-frf-forest">
            Fair Pay for Village Farmers
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
            We partner directly with verified village farmers and women-led kitchens, handling
            branding, safe packaging, FSSAI checks, and nationwide &amp; global shipping under First
            Rain Farms.
          </p>
        </div>

        <div className="frf-paper-card rounded-3xl p-6">
          <QrCode className="h-6 w-6 text-frf-terracotta" />
          <h2 className="mt-3 font-heading text-lg font-bold text-frf-forest">
            QR Origin Code on Every Pack
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
            Every batch carries a unique QR code linking straight to its village origin, harvest
            date, FSSAI license, and best-before date—so you always know what is on your table.
          </p>
        </div>

        <div className="frf-paper-card rounded-3xl p-6">
          <ShieldCheck className="h-6 w-6 text-frf-terracotta" />
          <h2 className="mt-3 font-heading text-lg font-bold text-frf-forest">
            Quality Checked Before Dispatch
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
            Only active, FSSAI-verified producers ship through First Rain Farms. If anything ever
            arrives damaged, we replace or refund within 48 hours.
          </p>
        </div>
      </section>

      {/* Village Partner Map Cards */}
      <section className="mt-14">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
          Where Your Food Grows
        </p>
        <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
          Our Sourcing Villages
        </h2>

        <div className="mt-7 grid gap-5 sm:grid-cols-2">
          {VILLAGE_CLUSTERS.map((cluster) => (
            <article key={cluster.village} className="frf-paper-card rounded-3xl p-6">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                <MapPin className="h-3.5 w-3.5" />
                {cluster.village}
              </p>
              <h3 className="mt-2 font-heading text-xl font-bold text-frf-forest">
                {cluster.specialty}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">{cluster.story}</p>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/collections/all"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
          >
            Shop Village Harvests
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/batch/FRF-GHE-2612A"
            className="inline-flex min-h-12 items-center gap-2 rounded-full border border-frf-forest/25 bg-white px-6 text-sm font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
          >
            <QrCode className="h-4 w-4 text-frf-terracotta" />
            Try Live QR Batch Trace
          </Link>
        </div>
      </section>
    </div>
  );
}
