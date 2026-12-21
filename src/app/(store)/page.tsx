import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Globe, QrCode } from 'lucide-react';
import { HomeHero } from '@/components/store/home-hero';
import { HomeMarketShelf } from '@/components/store/home-market-shelf';
import { getAllApprovedProducts } from '@/lib/catalog/queries';

export const revalidate = 300; // ISR storefront refresh

export default async function HomePage() {
  const products = await getAllApprovedProducts();

  // Extract live harvest batch ledger rows directly from approved catalog data
  const liveBatches = products
    .flatMap((p) => {
      const firstVariant = p.variants[0];
      const firstBatch = firstVariant?.batches[0];
      if (!firstVariant || !firstBatch) return [];
      return [
        {
          batchCode: firstBatch.batchCode,
          productTitle: p.title,
          village: p.villageOrigin,
          harvestDate: firstBatch.harvestDate,
          available: firstBatch.available,
        },
      ];
    })
    .slice(0, 4);

  return (
    <div className="bg-white">
      {/* 1. COMPACT BRIGHT STUDIO SPLIT HERO (Zero dark overlays, products visible immediately below) */}
      <HomeHero />

      {/* 2. INSTANT-SHOPPABLE TABBED MARKET SHELF */}
      <HomeMarketShelf products={products} />

      {/* 3. TIGHT 2-COLUMN ARCHITECTURAL UTILITY BAND: LIVE BATCH LEDGER + DISPATCH & ORIGIN */}
      <section className="border-t border-frf-forest/12 bg-frf-cream-light">
        <div className="mx-auto grid max-w-7xl divide-y divide-frf-forest/12 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left: Live Harvest Batch Ledger Table */}
          <div className="px-4 py-10 sm:px-6 lg:col-span-7 lg:px-8 lg:py-12">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
                  QR Batch Traceability
                </p>
                <h2 className="mt-1 font-heading text-xl font-bold text-frf-forest sm:text-2xl">
                  Current Harvest Ledger
                </h2>
              </div>
              <QrCode className="h-5 w-5 text-frf-forest/45" />
            </div>

            <div className="mt-5 overflow-x-auto border-t border-frf-forest/12">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-frf-forest/10 font-mono text-[10px] uppercase tracking-wider text-frf-forest/55">
                    <th className="py-2.5 pr-3">Batch</th>
                    <th className="py-2.5 pr-3">Harvest</th>
                    <th className="hidden py-2.5 pr-3 sm:table-cell">Origin</th>
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 text-right">Verify</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-frf-forest/10">
                  {liveBatches.map((b) => (
                    <tr key={b.batchCode} className="hover:bg-white/70">
                      <td className="py-3 pr-3 font-mono text-[11px] font-semibold text-frf-forest">
                        {b.batchCode}
                      </td>
                      <td className="py-3 pr-3 font-medium text-frf-forest">{b.productTitle}</td>
                      <td className="hidden py-3 pr-3 text-frf-forest/65 sm:table-cell">
                        {b.village}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[11px] text-frf-forest/65">
                        {b.harvestDate}
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          href={`/batch/${b.batchCode}`}
                          className="inline-flex items-center gap-0.5 font-semibold text-frf-terracotta hover:text-frf-forest"
                        >
                          Inspect
                          <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Weekly Global Dispatch + Direct Farmer Sourcing */}
          <div className="flex flex-col divide-y divide-frf-forest/12 lg:col-span-5">
            {/* Friday Global Dispatch */}
            <div className="px-4 py-8 sm:px-6 lg:px-8">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
                  Weekly Export · INTL-2026-W52
                </p>
                <Globe className="h-4 w-4 text-frf-forest/50" />
              </div>
              <h3 className="mt-1.5 font-heading text-lg font-bold text-frf-forest">
                Worldwide Shipping Every Friday
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/70">
                Orders placed by Wednesday 11:59 PM IST are consolidated at our hub and air-shipped
                every Friday to the US, UK, Canada, UAE &amp; Singapore (0% GST under LUT).
              </p>
              <Link
                href="/global-shipping"
                className="mt-3.5 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.12em] text-frf-forest underline underline-offset-4 hover:text-frf-terracotta"
              >
                View Export Schedule &amp; Rates
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Quiet Direct-from-Village Origin Note */}
            <div className="flex items-center gap-4 px-4 py-8 sm:px-6 lg:px-8">
              <div className="relative h-20 w-24 shrink-0 overflow-hidden border border-frf-forest/12">
                <Image
                  src="/brand/banners/about-us-banner.webp"
                  alt="First Rain Farms village partner farms"
                  fill
                  sizes="96px"
                  className="object-cover"
                />
              </div>
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-frf-forest/55">
                  Direct Sourcing
                </p>
                <p className="mt-1 text-xs leading-relaxed text-frf-forest/80">
                  Sourced directly from partner villages in Andhra Pradesh, Tamil Nadu &amp;
                  Karnataka. Fair pay for farmers, 48-hour replacement promise for your kitchen.
                </p>
                <Link
                  href="/our-villages"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-frf-terracotta hover:text-frf-forest"
                >
                  Meet our villages
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
