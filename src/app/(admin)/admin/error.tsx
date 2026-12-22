'use client';

import { ConsoleErrorView } from '@/components/console/ConsoleErrorView';

export default function AdminError({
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
        homeHref="/admin"
        homeLabel="Back to Admin Dashboard"
      />
    </div>
  );
}
