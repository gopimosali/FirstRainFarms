import { Flame, PackageCheck, Sprout, Sun, Truck } from 'lucide-react';
import Link from 'next/link';
import type { StorefrontProduct } from '@/lib/catalog/sample-catalog';

const PACKAGING_LABELS: Record<string, string> = {
  GLASS_JAR: 'protective glass jars',
  PET_EXPORT: 'travel-safe food-grade jars',
  TIN: 'sealed food-grade tins',
  POUCH: 'moisture-safe pouches',
  BOX: 'ventilated protective boxes',
};

interface TimelineStep {
  number: string;
  label: string;
  title: string;
  detail: string;
  icon: typeof Sprout;
}

export function buildProductSoilTimelineSteps(product: StorefrontProduct): TimelineStep[] {
  const primaryVariant = product.variants[0];
  const isMadeToOrder = Boolean(primaryVariant?.isMadeToOrder);
  const dispatchDays = primaryVariant?.madeToOrderDispatchDays ?? 2;
  const packagingLabel =
    (primaryVariant?.packagingType && PACKAGING_LABELS[primaryVariant.packagingType]) ||
    'food-grade protective packs';
  const latestBatch = primaryVariant?.batches[0];
  const origin = `${product.villageOrigin}, ${product.stateOrigin}`;

  if (isMadeToOrder) {
    return [
      {
        number: '01',
        label: 'Village Farm',
        title: `Grown in ${product.villageOrigin}`,
        detail: `Sourced directly from ${product.vendorName} in ${origin} — grown in small village plots without warehouse stockpiling.`,
        icon: Sun,
      },
      {
        number: '02',
        label: 'Picked to Order',
        title: 'Freshly picked after you order',
        detail:
          'Not kept in storage. Your produce stays on the farm until your order is confirmed, then it is picked fresh.',
        icon: Sprout,
      },
      {
        number: '03',
        label: 'Sorted & Packed',
        title: 'Hand-checked & packed fresh',
        detail: `Each lot is hand-sorted for freshness right after picking and packed in ${packagingLabel} for safe transit.`,
        icon: PackageCheck,
      },
      {
        number: '04',
        label: 'Fast Dispatch',
        title: `Dispatched within ${dispatchDays} ${dispatchDays === 1 ? 'day' : 'days'}`,
        detail:
          'Sent directly from our farm network so it reaches your home quickly at natural peak freshness.',
        icon: Truck,
      },
    ];
  }

  return [
    {
      number: '01',
      label: 'Village Origin',
      title: `Sourced in ${product.villageOrigin}`,
      detail: `Grown and gathered by ${product.vendorName} in ${origin}, preserving single-origin village traceability.`,
      icon: Sun,
    },
    {
      number: '02',
      label: 'Village Craft',
      title: 'Prepared in small batches',
      detail:
        'Made in small village runs using traditional preparation methods that protect natural aroma, texture, and authentic taste.',
      icon: Flame,
    },
    {
      number: '03',
      label: 'Batch-Dated',
      title: latestBatch?.batchCode ? `Sealed · Batch ${latestBatch.batchCode}` : 'Sealed fresh by batch',
      detail: `${
        latestBatch?.harvestDate
          ? `Harvested ${latestBatch.harvestDate} and packed`
          : 'Quality-checked and packed'
      } in ${packagingLabel} with an honest batch date and best-before label.`,
      icon: PackageCheck,
    },
    {
      number: '04',
      label: 'Safe Delivery',
      title: 'Cushioned to your doorstep',
      detail: product.isExportEligible
        ? 'Protected with eco-cushioning for pan-India shipping and weekly Friday international dispatches.'
        : 'Protected with eco-cushioning for safe pan-India delivery straight to your home.',
      icon: Truck,
    },
  ];
}

export function ProductSoilTimeline({ product }: { product: StorefrontProduct }) {
  const steps = buildProductSoilTimelineSteps(product);
  const primaryBatchCode = product.variants[0]?.batches[0]?.batchCode;

  return (
    <section
      aria-labelledby="product-soil-timeline-heading"
      className="mt-14 border-t border-frf-forest/12 pt-10"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-frf-terracotta">
            From First Rain to Life
          </p>
          <h2
            id="product-soil-timeline-heading"
            className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl"
          >
            How this {product.title.toLowerCase()} reaches your home
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {primaryBatchCode && (
            <Link
              href={`/batch/${encodeURIComponent(primaryBatchCode)}`}
              className="rounded-full border border-frf-forest/20 bg-white px-3.5 py-1.5 font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              Inspect Batch {primaryBatchCode}
            </Link>
          )}
          <Link
            href="/our-villages"
            className="font-semibold text-frf-terracotta underline-offset-4 hover:underline"
          >
            Our Village Story →
          </Link>
        </div>
      </div>

      <ol className="relative mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <li
              key={step.number}
              className="frf-paper-card relative flex flex-col rounded-2xl p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-frf-terracotta/12 text-frf-terracotta">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-bold tracking-wider text-frf-forest/45">
                  {step.number} · {step.label.toUpperCase()}
                </span>
              </div>

              <h3 className="mt-4 font-heading text-base font-bold leading-snug text-frf-forest">
                {step.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-frf-forest/75">{step.detail}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
