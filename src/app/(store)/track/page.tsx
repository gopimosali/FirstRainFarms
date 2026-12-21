import { type Metadata } from 'next';
import { TrackOrderClient } from '@/components/store/track-order-client';

export const metadata: Metadata = {
  title: 'Track Order & Verify Harvest Batch',
  description:
    'Track your First Rain Farms domestic or Friday international order, or verify the village origin QR batch code on your pack.',
};

export default function TrackPage() {
  return <TrackOrderClient />;
}
