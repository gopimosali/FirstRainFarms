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
    <section className="relative flex min-h-[76svh] items-end overflow-hidden bg-frf-forest-deep sm:min-h-[80vh] lg:items-center">
      <Image
        src="/brand/banners/hero-banner.webp"
        alt="First Rain Farms village harvest on sunlit teakwood veranda"
        fill
        priority
        sizes="100vw"
        className="object-cover object-[72%_center] sm:object-center"
      />
      {/* Layered warm forest scrim: clear view of branded products on right, readable copy on left */}
      <div className="absolute inset-0 bg-gradient-to-t from-frf-forest-deep/92 via-frf-forest-deep/45 to-frf-forest-deep/10 lg:bg-gradient-to-r lg:from-frf-forest-deep/88 lg:via-frf-forest-deep/45 lg:to-transparent" />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-10 pt-24 sm:px-6 lg:px-8 lg:py-20">
        <div className="max-w-lg">
          <p className="frf-ornament text-[11px] font-semibold uppercase tracking-[0.22em] text-frf-ochre">
            {copy.hero.eyebrow}
          </p>
          <h1 className="mt-3 font-heading text-4xl font-bold leading-[1.15] tracking-tight text-frf-cream sm:text-5xl lg:text-[54px]">
            {copy.hero.headlinePrefix}{' '}
            <span className="font-accent font-normal italic text-frf-ochre">
              {copy.hero.headlineAccent}
            </span>
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-frf-cream/85 sm:text-base">
            {copy.hero.subcopy}
          </p>

          {/* Thumb-Zone Mobile CTAs */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/collections/all"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-frf-ochre px-7 text-sm font-bold text-frf-forest shadow-lg transition-colors hover:bg-frf-cream"
            >
              {copy.hero.primaryCta}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/batch/FRF-GHE-2612A"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-frf-cream/35 bg-frf-forest-deep/45 px-6 text-sm font-semibold text-frf-cream backdrop-blur-sm transition-colors hover:border-frf-ochre hover:text-frf-ochre"
            >
              <QrCode className="h-4 w-4 text-frf-ochre" />
              {copy.hero.secondaryCta}
            </Link>
          </div>

          {/* Compact Craft Metrics */}
          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-frf-cream/20 pt-5 text-frf-cream">
            <div>
              <p className="font-heading text-lg font-bold text-frf-ochre sm:text-xl">100%</p>
              <p className="text-[11px] text-frf-cream/75">{copy.hero.metricTrace}</p>
            </div>
            <div>
              <p className="font-heading text-lg font-bold text-frf-ochre sm:text-xl">Fresh</p>
              <p className="text-[11px] text-frf-cream/75">{copy.hero.metricFefo}</p>
            </div>
            <div>
              <p className="font-heading text-lg font-bold text-frf-ochre sm:text-xl">Friday</p>
              <p className="text-[11px] text-frf-cream/75">{copy.hero.metricExport}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
