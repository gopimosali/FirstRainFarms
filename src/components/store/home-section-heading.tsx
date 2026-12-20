'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { getCopy } from '@/lib/i18n/translations';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function HomeSectionHeading({
  variant,
}: {
  variant: 'craft' | 'flagships' | 'trace' | 'reviews';
}) {
  const language = useDeliveryContextStore((s) => s.language);
  const s = getCopy(language).sections;

  if (variant === 'craft') {
    return (
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
            {s.shopByCraftEyebrow}
          </p>
          <h2 className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
            {s.shopByCraftTitle}
          </h2>
        </div>
        <Link
          href="/collections/all"
          className="hidden text-xs font-bold uppercase tracking-wider text-frf-terracotta hover:text-frf-forest sm:inline-flex sm:items-center sm:gap-1"
        >
          {s.allCategories} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  if (variant === 'flagships') {
    return (
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
            {s.flagshipsEyebrow}
          </p>
          <h2 className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
            {s.flagshipsTitle}
          </h2>
        </div>
        <Link
          href="/collections/all?is_trial_size=true"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta hover:text-frf-forest"
        >
          {s.startTrial} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  if (variant === 'trace') {
    return (
      <>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
          {s.traceEyebrow}
        </p>
        <h2 className="mt-2 font-heading text-2xl font-bold leading-snug text-frf-forest sm:text-4xl">
          {s.traceTitle}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-frf-forest/80 sm:text-base">
          {s.traceBody}
        </p>
      </>
    );
  }

  return (
    <div className="text-center">
      <p className="frf-ornament text-[11px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
        {s.reviewsEyebrow}
      </p>
      <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
        {s.reviewsTitle}
      </h2>
    </div>
  );
}
