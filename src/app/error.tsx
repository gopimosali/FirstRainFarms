'use client';

import { ConsoleErrorView } from '@/components/console/ConsoleErrorView';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-[#FAF8F3] px-4 py-12">
      <ConsoleErrorView
        error={error}
        reset={reset}
        homeHref="/"
        homeLabel="Back to Storefront"
      />
    </div>
  );
}
