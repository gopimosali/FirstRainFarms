import { type Metadata } from 'next';
import { Suspense } from 'react';
import { TrackOrderClient } from '@/components/store/track-order-client';

export const metadata: Metadata = {
  title: 'Track Order & Verify Harvest Batch',
  description:
    'Check real-time dispatch and courier status for your First Rain Farms order, or verify the harvest batch code printed on your pack.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function TrackPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-2xl px-4 py-14 text-center text-sm text-frf-forest/65">
          Loading order tracker…
        </div>
      }
    >
      <TrackOrderClient />
    </Suspense>
  );
}
