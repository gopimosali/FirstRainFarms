'use client';

import { ConsoleErrorView } from '@/components/console/ConsoleErrorView';

export default function StaffError({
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
        homeHref="/staff"
        homeLabel="Back to Operations Desk"
      />
    </div>
  );
}
