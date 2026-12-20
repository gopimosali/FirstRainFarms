import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarClock, Plane, ShieldCheck } from 'lucide-react';
import { ExportCountdownBand } from '@/components/store/export-countdown-band';
import { ProductCard } from '@/components/store/product-card';
import { queryCatalogProducts } from '@/lib/catalog/queries';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Weekly Global Shipping — USA, UK, UAE, Canada, Australia & Singapore',
  description:
    'We collect all international orders through Wednesday 11:59 PM IST, quality-check and seal them at our export hub, and fly them worldwide every Friday.',
};

const EXPORT_STEPS = [
  {
    step: '01',
    icon: CalendarClock,
    title: 'Order by Wednesday 11:59 PM IST',
    body: 'Choose your destination country and add export-ready tins and pouches to your cart. All orders placed through Wednesday night join that week’s Friday air batch.',
  },
  {
    step: '02',
    icon: ShieldCheck,
    title: 'Thursday Hub QC & Export Packing',
    body: 'Village farmers send fresh packs to our Hyderabad consolidation hub, where every pack is double-sealed, checked for shelf life (60–90+ days remaining), and cleared with export paperwork.',
  },
  {
    step: '03',
    icon: Plane,
    title: 'Friday Worldwide Air Dispatch',
    body: 'Our weekly consolidated shipment flies every Friday via ShiprocketX / DHL / FedEx—cutting per-kg air freight costs and reaching doorsteps in 5–10 days with live tracking.',
  },
];

export default async function GlobalShippingPage() {
  const exportProducts = await queryCatalogProducts({
    category_slug: 'all',
    shipping_type: 'intl_export',
    sort_by: 'featured',
  });

  return (
    <div>
      {/* Dedicated Weekly Export Hero Band */}
      <ExportCountdownBand />

      {/* 3-Step Weekly Process */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
            How Weekly Export Works
          </p>
          <h1 className="mt-2 font-heading text-3xl font-bold text-frf-forest sm:text-4xl">
            Fresh From Indian Villages to Your Doorstep Abroad
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
            Instead of expensive individual courier boxes, we group all overseas orders into one
            fresh weekly air shipment—keeping international shipping affordable while guaranteeing
            fresh village batches.
          </p>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {EXPORT_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="frf-paper-card rounded-3xl p-6">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-frf-terracotta">
                    STEP {item.step}
                  </span>
                  <Icon className="h-5 w-5 text-frf-forest" />
                </div>
                <h2 className="mt-3 font-heading text-lg font-bold text-frf-forest">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">{item.body}</p>
              </div>
            );
          })}
        </div>

        {/* Export-Eligible Products */}
        <div className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
                Customs-Cleared Pantry
              </p>
              <h2 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                Export-Ready Packs for This Friday’s Flight
              </h2>
            </div>
            <Link
              href="/policies/shipping"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-frf-forest underline underline-offset-4 hover:text-frf-terracotta"
            >
              Read full shipping policy
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {exportProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
