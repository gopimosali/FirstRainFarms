'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';
import Link from 'next/link';

export default function AccountError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="rounded-xl border border-frf-forest/12 bg-white p-6 text-center shadow-2xs sm:p-8">
      <AlertCircle className="mx-auto h-7 w-7 text-frf-terracotta" />
      <h1 className="mt-3 font-heading text-xl font-bold text-frf-forest">
        Could not load your account right now
      </h1>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-frf-forest/70">
        Please try refreshing this page. Your orders and wallet balance are safe.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
        >
          <RotateCcw className="h-4 w-4" />
          Try Again
        </button>
        <Link
          href="/shop"
          className="inline-flex min-h-11 items-center rounded-lg border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-ivory"
        >
          Browse Harvests
        </Link>
      </div>
    </div>
  );
}
