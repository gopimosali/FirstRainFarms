'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, QrCode } from 'lucide-react';
import { getCopy } from '@/lib/i18n/translations';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function HomeHero() {
  const language = useDeliveryContextStore((s) => s.language);
  const copy = getCopy(language);

  return (
    <section className="border-b border-frf-forest/12 bg-white">
      <div className="mx-auto grid max-w-7xl items-center gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-10">
        {/* Left: Crisp, Bright Editorial Typography */}
        <div className="order-2 lg:order-1 lg:col-span-5">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-frf-terracotta">
            {copy.hero.eyebrow}
          </p>
          <h1 className="mt-2.5 font-heading text-3xl font-bold leading-[1.15] tracking-tight text-frf-forest sm:text-4xl lg:text-[42px]">
            {copy.hero.headlinePrefix}{' '}
            <span className="font-accent font-normal italic text-frf-terracotta">
              {copy.hero.headlineAccent}
            </span>
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-frf-forest/75">
            {copy.hero.subcopy}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <a
              href="#market-shelf"
              className="inline-flex min-h-11 items-center justify-center gap-2 bg-frf-forest px-6 text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-frf-terracotta"
            >
              {copy.hero.primaryCta}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
            <Link
              href="/batch/FRF-GHE-2612A"
              className="inline-flex min-h-11 items-center justify-center gap-2 border border-frf-forest/20 bg-white px-5 text-xs font-semibold uppercase tracking-[0.12em] text-frf-forest transition-colors hover:border-frf-forest"
            >
              <QrCode className="h-3.5 w-3.5 text-frf-terracotta" />
              {copy.hero.secondaryCta}
            </Link>
          </div>

          <p className="mt-5 border-t border-frf-forest/10 pt-3.5 text-[11px] font-medium text-frf-forest/60">
            {copy.hero.metricTrace} · {copy.hero.metricFefo} · {copy.hero.metricExport}
          </p>
        </div>

        {/* Right: Unobstructed, Bright Studio-Framed Harvest Photo (Zero Dark Overlay) */}
        <div className="order-1 lg:order-2 lg:col-span-7">
          <div className="relative aspect-[16/9] w-full overflow-hidden border border-frf-forest/12 bg-frf-cream-light">
            <Image
              src="/brand/banners/hero-banner.webp"
              alt="First Rain Farms Cow Ghee, Cold-Pressed Groundnut Oil, Turmeric Powder, Millets, and Fresh Mangoes"
              fill
              priority
              quality={95}
              sizes="(max-width: 1024px) 100vw, 58vw"
              className="object-cover object-[center_56%]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
