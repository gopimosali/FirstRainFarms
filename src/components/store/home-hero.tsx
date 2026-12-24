'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Sparkles, Sprout } from 'lucide-react';
import { getCopy } from '@/lib/i18n/translations';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function HomeHero() {
  const language = useDeliveryContextStore((s) => s.language);
  const copy = getCopy(language);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8">
      <div className="overflow-hidden rounded-2xl border border-frf-forest/10 bg-gradient-to-br from-frf-cream via-frf-cream/80 to-white shadow-[0_2px_12px_rgba(30,63,50,0.05)]">
        <div className="grid items-center gap-6 p-5 sm:p-8 lg:grid-cols-12 lg:gap-10 lg:p-10">
          {/* Left: Clear E-Commerce Proposition + Instant Shop CTAs */}
          <div className="order-2 lg:order-1 lg:col-span-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-frf-terracotta shadow-2xs">
              <Sparkles className="h-3.5 w-3.5 text-frf-ochre" />
              {copy.hero.eyebrow}
            </span>

            <h1 className="mt-3.5 font-heading text-3xl font-bold leading-[1.15] tracking-tight text-frf-forest sm:text-4xl lg:text-[42px]">
              {copy.hero.headlinePrefix}{' '}
              <span className="font-accent font-normal italic text-frf-terracotta">
                {copy.hero.headlineAccent}
              </span>
            </h1>

            <p className="mt-3 max-w-lg text-sm leading-relaxed text-frf-forest/80 sm:text-[15px]">
              {copy.hero.subcopy}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/shop"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-frf-forest px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-frf-terracotta"
              >
                {copy.hero.primaryCta}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/our-villages"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-frf-forest/20 bg-white px-5 text-sm font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
              >
                <Sprout className="h-4 w-4 text-frf-terracotta" />
                {copy.hero.secondaryCta}
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-frf-forest/10 pt-4 text-xs font-medium text-frf-forest/80">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-frf-sage" />
                Direct From Village Farms
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-frf-sage" />
                Made the Traditional Way
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-frf-sage" />
                Harvest Date on Every Pack
              </span>
            </div>
          </div>

          {/* Right: Warm, Bright, Unobstructed Hero Product Photo */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-frf-forest/10 bg-white shadow-sm">
              <Image
                src="https://cdn.firstrainfarms.com/banners/hero-banner.webp"
                alt="First Rain Farms Cow Ghee, Cold-Pressed Groundnut Oil, Turmeric Powder, Millets, and Fresh Mangoes"
                fill
                priority
                quality={95}
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover object-[center_56%]"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
