'use client';

import Link from 'next/link';
import { Globe, PackageCheck, Plane, ShieldCheck } from 'lucide-react';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

const CORRIDORS = [
  { code: 'US', label: 'USA & Canada', transit: '7–10 days' },
  { code: 'GB', label: 'UK & Europe', transit: '7–10 days' },
  { code: 'AE', label: 'UAE & Singapore', transit: '5–8 days' },
];

export function ExportCountdownBand() {
  const { destination_country_code, setDeliveryLocation } = useDeliveryContextStore();
  const isExport = destination_country_code !== 'IN';

  return (
    <section id="weekly-export" className="relative scroll-mt-24 overflow-hidden bg-frf-forest text-frf-cream">
      {/* Warm ochre decorative glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-frf-ochre/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-frf-terracotta/15 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="frf-ornament text-xs font-semibold uppercase tracking-[0.2em] text-frf-ochre">
              Worldwide Shipping
            </p>
            <h2 className="mt-3 font-heading text-2xl font-bold leading-snug text-frf-cream sm:text-4xl">
              Shipped Fresh to Families Abroad — Every Friday.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-frf-cream/80 sm:text-base">
              We collect all international orders by Wednesday night (11:59 PM IST), pack them
              safely at our hub, and ship them together every Friday to the US, UK, UAE, Canada,
              and more.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  setDeliveryLocation({
                    destination_country_code: isExport ? 'IN' : 'US',
                    delivery_pincode: isExport ? '500081' : null,
                  })
                }
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-frf-ochre px-6 text-sm font-bold text-frf-forest transition-colors hover:bg-frf-cream"
              >
                <Globe className="h-4 w-4" />
                {isExport
                  ? `Shipping to ${destination_country_code} (Switch to India)`
                  : 'Shop for Delivery Abroad'}
              </button>
              <Link
                href="/collections/all?shipping_type=intl_export"
                className="inline-flex min-h-12 items-center rounded-full border border-frf-cream/30 px-6 text-sm font-semibold text-frf-cream transition-colors hover:border-frf-ochre hover:text-frf-ochre"
              >
                View International Products
              </Link>
            </div>
          </div>

          {/* Right: Weekly Flight Schedule Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-frf-cream/15 bg-frf-forest-deep/80 p-5 backdrop-blur-sm sm:p-6">
              <div className="flex items-center justify-between border-b border-frf-cream/15 pb-4">
                <div className="flex items-center gap-2.5">
                  <Plane className="h-5 w-5 text-frf-ochre" />
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-frf-ochre">
                      Next Friday Shipment
                    </p>
                    <p className="font-mono text-sm font-bold text-frf-cream">INTL-2026-W52</p>
                  </div>
                </div>
                <span className="rounded-full bg-frf-ochre/20 px-3 py-1 text-xs font-bold text-frf-ochre">
                  Order by Wed 11:59 PM IST
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {CORRIDORS.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setDeliveryLocation({ destination_country_code: c.code })}
                    className={`flex min-h-11 w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left text-xs transition-colors ${
                      destination_country_code === c.code
                        ? 'border-frf-ochre bg-frf-ochre/15 text-frf-cream'
                        : 'border-frf-cream/12 bg-frf-cream/5 text-frf-cream/85 hover:border-frf-ochre/60'
                    }`}
                  >
                    <span className="font-semibold">{c.label}</span>
                    <span className="text-frf-ochre">{c.transit}</span>
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-frf-cream/15 pt-4 text-[11px] text-frf-cream/75">
                <p className="inline-flex items-center gap-1.5">
                  <PackageCheck className="h-3.5 w-3.5 text-frf-ochre" />
                  Fresh Long Shelf Life
                </p>
                <p className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-frf-ochre" />
                  No Indian GST Charged
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
