'use client';

import { ConsoleErrorView } from '@/components/console/ConsoleErrorView';

export default function VendorError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="py-10">
      <ConsoleErrorView
        error={error}
        reset={reset}
        homeHref="/vendor"
        homeLabel="Back to Vendor Dashboard"
      />
    </div>
  );
}
