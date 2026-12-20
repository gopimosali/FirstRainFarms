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
    <section className="relative overflow-hidden bg-frf-forest-deep">
      {/* Mobile (< lg): Bright, 100% unobstructed full-bleed branded product photo on top */}
      <div className="relative aspect-[16/10] w-full bg-frf-forest-deep lg:hidden">
        <Image
          src="/brand/banners/hero-banner.webp"
          alt="First Rain Farms Cow Ghee, Turmeric Powder, and Cold-Pressed Groundnut Oil"
          fill
          priority
          quality={95}
          sizes="100vw"
          className="object-cover object-[72%_center]"
        />
      </div>

      {/* Desktop (lg+): Full-bleed sunlit hero with scrim strictly on the left veranda wall */}
      <div className="relative hidden min-h-[76vh] items-center lg:flex">
        <Image
          src="/brand/banners/hero-banner.webp"
          alt="First Rain Farms Cow Ghee, Turmeric Powder, and Cold-Pressed Groundnut Oil"
          fill
          priority
          quality={95}
          sizes="100vw"
          className="object-cover object-center"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-frf-forest-deep/92 via-frf-forest-deep/55 via-42% to-transparent to-62%" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-8 py-20">
          <div className="max-w-md">
            <p className="frf-ornament text-[11px] font-semibold uppercase tracking-[0.22em] text-frf-ochre">
              {copy.hero.eyebrow}
            </p>
            <h1 className="mt-3 font-heading text-5xl font-bold leading-[1.15] tracking-tight text-frf-cream">
              {copy.hero.headlinePrefix}{' '}
              <span className="font-accent font-normal italic text-frf-ochre">
                {copy.hero.headlineAccent}
              </span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-frf-cream/90">
              {copy.hero.subcopy}
            </p>

            <div className="mt-7 flex items-center gap-3">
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

            <div className="mt-8 grid grid-cols-3 gap-4 border-t border-frf-cream/20 pt-5 text-frf-cream">
              <div>
                <p className="font-heading text-xl font-bold text-frf-ochre">100%</p>
                <p className="text-[11px] text-frf-cream/80">{copy.hero.metricTrace}</p>
              </div>
              <div>
                <p className="font-heading text-xl font-bold text-frf-ochre">Fresh</p>
                <p className="text-[11px] text-frf-cream/80">{copy.hero.metricFefo}</p>
              </div>
              <div>
                <p className="font-heading text-xl font-bold text-frf-ochre">Friday</p>
                <p className="text-[11px] text-frf-cream/80">{copy.hero.metricExport}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile (< lg): Clean Deep Forest Editorial Copy Block below unobstructed photo */}
      <div className="px-4 pb-8 pt-6 text-frf-cream sm:px-6 lg:hidden">
        <p className="frf-ornament text-[11px] font-semibold uppercase tracking-[0.2em] text-frf-ochre">
          {copy.hero.eyebrow}
        </p>
        <h1 className="mt-2.5 font-heading text-3xl font-bold leading-[1.15] sm:text-4xl">
          {copy.hero.headlinePrefix}{' '}
          <span className="font-accent font-normal italic text-frf-ochre">
            {copy.hero.headlineAccent}
          </span>
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-frf-cream/85">{copy.hero.subcopy}</p>

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/collections/all"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-frf-ochre px-6 text-sm font-bold text-frf-forest shadow-md transition-colors hover:bg-frf-cream"
          >
            {copy.hero.primaryCta}
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/batch/FRF-GHE-2612A"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-frf-cream/30 px-5 text-sm font-semibold text-frf-cream hover:border-frf-ochre hover:text-frf-ochre"
          >
            <QrCode className="h-4 w-4 text-frf-ochre" />
            {copy.hero.secondaryCta}
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-3 border-t border-frf-cream/15 pt-4">
          <div>
            <p className="font-heading text-base font-bold text-frf-ochre">100%</p>
            <p className="text-[11px] text-frf-cream/75">{copy.hero.metricTrace}</p>
          </div>
          <div>
            <p className="font-heading text-base font-bold text-frf-ochre">Fresh</p>
            <p className="text-[11px] text-frf-cream/75">{copy.hero.metricFefo}</p>
          </div>
          <div>
            <p className="font-heading text-base font-bold text-frf-ochre">Friday</p>
            <p className="text-[11px] text-frf-cream/75">{copy.hero.metricExport}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
