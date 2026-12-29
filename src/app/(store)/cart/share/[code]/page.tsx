import type { Metadata } from 'next';
import Link from 'next/link';
import { SharedCartView } from '@/components/store/shared-cart-view';
import { hydrateCartPayload } from '@/lib/cart/server';
import { loadSharedCartSnapshot } from '@/lib/cart/shared-cart';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Shared Cart',
  robots: { index: false, follow: false },
};

export default async function SharedCartPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const loaded = await loadSharedCartSnapshot(code);

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
          Shared Cart Link
        </p>
        <h1 className="mt-2 font-heading text-2xl font-bold text-frf-forest">
          This shared cart has expired
        </h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          {loaded.error} Shared cart links are cached for 7 days.
        </p>
        <Link
          href="/shop"
          className="mt-6 inline-flex min-h-12 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Shop Village Harvests
        </Link>
      </div>
    );
  }

  const hydrated = await hydrateCartPayload(
    {
      itemsJson: loaded.snapshot.items,
      destinationCountryCode: loaded.snapshot.destination_country_code,
      pincode: null,
      couponCode: null,
    },
    { includeUpsells: false },
  );

  const unavailableCount = Math.max(0, loaded.snapshot.items.length - hydrated.items.length);

  return (
    <SharedCartView
      code={code.trim()}
      items={hydrated.items}
      unavailableCount={unavailableCount}
      subtotalPaise={hydrated.subtotal_paise}
      destinationCountryCode={hydrated.destination_country_code}
    />
  );
}
