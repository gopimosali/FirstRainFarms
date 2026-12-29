'use client';

import { Flame, PackageCheck, Sprout, Sun, Truck } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { StorefrontProduct } from '@/lib/catalog/types';

const PACKAGING_LABELS: Record<string, string> = {
  GLASS_JAR: 'protective glass jars',
  PET_EXPORT: 'travel-safe food-grade jars',
  TIN: 'sealed food-grade tins',
  POUCH: 'moisture-safe pouches',
  BOX: 'ventilated protective boxes',
};

interface ProductTimelineStage {
  id: string;
  number: string;
  label: string;
  title: string;
  narrative: string;
  whyItMatters: string;
  image: string;
  imageAlt: string;
  caption: string;
  icon: typeof Sprout;
}

export function resolveDefaultTimelineStageImages(input: {
  imageUrls: string[];
  categoryHint: string;
  isMadeToOrder: boolean;
}): [string, string, string, string] {
  const cat = input.categoryHint.toLowerCase();
  const isMilletOrGrain = cat.includes('millet') || cat.includes('grain');
  const isFreshOrProduce = input.isMadeToOrder || cat.includes('fresh') || cat.includes('produce');
  const gallery = input.imageUrls.filter((u) => Boolean(u && u.trim().length > 0));

  const stage1 = isMilletOrGrain
    ? 'https://cdn.firstrainfarms.com/story/village-bullock-cart-sunrise.webp'
    : 'https://cdn.firstrainfarms.com/story/village-monsoon-clouds.webp';

  const stage2 =
    input.isMadeToOrder && gallery.length >= 3
      ? gallery[1]!
      : isFreshOrProduce
        ? 'https://cdn.firstrainfarms.com/story/village-lane-harvest.webp'
        : isMilletOrGrain
          ? 'https://cdn.firstrainfarms.com/story/nature-goodness-harvest.webp'
          : 'https://cdn.firstrainfarms.com/story/traditional-craft-preparation.webp';

  const stage3 =
    gallery.length >= 3
      ? gallery[2]!
      : gallery[0] ??
        (isFreshOrProduce
          ? 'https://cdn.firstrainfarms.com/banners/category-millets-produce-pickles.webp'
          : 'https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp');

  const stage4 =
    gallery.length >= 4
      ? gallery[gallery.length - 1]!
      : gallery[1] ??
        (isFreshOrProduce || isMilletOrGrain || cat.includes('pickle')
          ? 'https://cdn.firstrainfarms.com/banners/category-millets-produce-pickles.webp'
          : 'https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp');

  return [stage1, stage2, stage3, stage4];
}

export function buildProductSoilTimelineSteps(product: StorefrontProduct): ProductTimelineStage[] {
  const primaryVariant = product.variants[0];
  const isMadeToOrder = Boolean(primaryVariant?.isMadeToOrder);
  const dispatchDays = primaryVariant?.madeToOrderDispatchDays ?? 1;
  const dispatchWindowLabel = dispatchDays === 1 ? '24 hours' : `${dispatchDays} days`;
  const packagingLabel =
    (primaryVariant?.packagingType && PACKAGING_LABELS[primaryVariant.packagingType]) ||
    'food-grade protective packs';
  const latestBatch = primaryVariant?.batches[0];
  const origin = `${product.villageOrigin}, ${product.stateOrigin}`;

  const [defaultStage1Image, defaultStage2Image, defaultStage3Image, defaultStage4Image] =
    resolveDefaultTimelineStageImages({
      imageUrls: product.imageUrls,
      categoryHint: `${product.parentCategorySlug ?? ''} ${product.parentCategoryName ?? ''} ${product.categorySlug} ${product.categoryName}`,
      isMadeToOrder,
    });

  const defaults: ProductTimelineStage[] = isMadeToOrder
    ? [
        {
          id: 'stage-village-farm',
          number: '01',
          label: 'Village Farm',
          title: `Grown in ${product.villageOrigin}, ${product.stateOrigin}`,
          narrative:
            product.vendorVillageStory.trim() ||
            `Sourced directly from ${product.vendorName} in ${origin}. Grown in small village plots by farming families we work with directly — never pooled from anonymous wholesale mandis.`,
          whyItMatters:
            'Knowing the exact village and farming family keeps every pack honest, fresh, and single-origin.',
          image: defaultStage1Image,
          imageAlt: `Village farmland in ${origin}`,
          caption: `Single-origin harvest from ${origin}.`,
          icon: Sun,
        },
        {
          id: 'stage-picked-to-order',
          number: '02',
          label: 'Picked to Order',
          title: 'Freshly picked after you order',
          narrative:
            'Not kept in cold storage or warehouse bins. Your produce stays on the farm until your order is confirmed, and is picked fresh specifically for your order.',
          whyItMatters:
            'Picking after confirmation preserves natural crunch, aroma, and farm-fresh flavour that stored produce loses.',
          image: defaultStage2Image,
          imageAlt: `Fresh village harvest gathered for ${product.title}`,
          caption: 'Picked fresh from the farm — never sitting on a warehouse shelf.',
          icon: Sprout,
        },
        {
          id: 'stage-sorted-packed',
          number: '03',
          label: 'Sorted & Packed',
          title: 'Hand-checked & packed fresh',
          narrative: `Right after picking, each lot is hand-sorted for freshness and packed in ${packagingLabel} with its real harvest date and batch code recorded before dispatch.`,
          whyItMatters:
            'Hand-sorting at the farm ensures only clean, tender, peak-quality produce makes it into your pack.',
          image: defaultStage3Image,
          imageAlt: product.title,
          caption: `Hand-sorted and packed in ${packagingLabel}.`,
          icon: PackageCheck,
        },
        {
          id: 'stage-fast-dispatch',
          number: '04',
          label: 'Fast Dispatch',
          title: `Dispatched within ${dispatchWindowLabel}`,
          narrative:
            'Sent straight from our farm network with protective transit packing so it reaches your home quickly at natural peak freshness.',
          whyItMatters:
            'Short farm-to-doorstep transit means your family enjoys produce just hours off the tree or plant.',
          image: defaultStage4Image,
          imageAlt: `${product.title} ready for delivery`,
          caption: `Dispatched within ${dispatchWindowLabel} of your order.`,
          icon: Truck,
        },
      ]
    : [
        {
          id: 'stage-village-origin',
          number: '01',
          label: 'Village Origin',
          title: `Sourced in ${product.villageOrigin}, ${product.stateOrigin}`,
          narrative:
            product.vendorVillageStory.trim() ||
            `Grown and gathered by ${product.vendorName} in ${origin}. Every lot is kept single-origin so you always know the village behind your food.`,
          whyItMatters:
            'Single-origin village sourcing preserves regional character and supports farming families directly.',
          image: defaultStage1Image,
          imageAlt: `Village farmland in ${origin}`,
          caption: `Sourced directly from ${origin}.`,
          icon: Sun,
        },
        {
          id: 'stage-village-craft',
          number: '02',
          label: 'Village Craft',
          title: 'Prepared in small batches',
          narrative:
            'Made in small village runs using traditional preparation methods — patient sun-curing, slow pressing, or small-lot crafting that respects every ingredient.',
          whyItMatters:
            'Small-batch traditional preparation protects natural oils, rich aroma, and authentic homemade taste.',
          image: defaultStage2Image,
          imageAlt: `Traditional village preparation for ${product.title}`,
          caption: 'Patient, small-batch village craft that honours traditional food knowledge.',
          icon: Flame,
        },
        {
          id: 'stage-batch-dated',
          number: '03',
          label: 'Batch-Dated',
          title: latestBatch?.batchCode
            ? `Sealed · Batch ${latestBatch.batchCode}`
            : 'Sealed fresh by batch',
          narrative: `${
            latestBatch?.harvestDate
              ? `Harvested ${latestBatch.harvestDate} and packed`
              : 'Quality-checked and packed'
          } in ${packagingLabel} with an honest batch code, harvest date, and best-before date.`,
          whyItMatters:
            'Every pack is dated and traceable so your family receives food from a fresh, recent run.',
          image: defaultStage3Image,
          imageAlt: product.title,
          caption: latestBatch?.batchCode
            ? `Traceable batch ${latestBatch.batchCode} packed in ${packagingLabel}.`
            : `Sealed fresh in ${packagingLabel}.`,
          icon: PackageCheck,
        },
        {
          id: 'stage-safe-delivery',
          number: '04',
          label: 'Safe Delivery',
          title: 'Cushioned to your doorstep',
          narrative: product.isExportEligible
            ? 'Wrapped in protective eco-cushioning for pan-India shipping and weekly Friday international dispatches.'
            : 'Wrapped in protective eco-cushioning for safe pan-India delivery straight to your home.',
          whyItMatters:
            'Thoughtful transit packing keeps every jar and pouch intact and aromatic from the village to your home.',
          image: defaultStage4Image,
          imageAlt: `${product.title} packed for delivery`,
          caption: 'Protected with eco-cushioning for safe doorstep delivery.',
          icon: Truck,
        },
      ];

  const overrides = product.journeySteps ?? [];
  return defaults.map((stage, idx) => {
    const custom = overrides[idx];
    if (!custom) return stage;
    return {
      ...stage,
      label: custom.label?.trim() || stage.label,
      title: custom.title?.trim() || stage.title,
      narrative: custom.narrative?.trim() || stage.narrative,
      whyItMatters: custom.whyItMatters?.trim() || stage.whyItMatters,
      image: custom.imageUrl?.trim() || stage.image,
      caption: custom.caption?.trim() || stage.caption,
    };
  });
}

export function ProductSoilTimeline({ product }: { product: StorefrontProduct }) {
  const stages = buildProductSoilTimelineSteps(product);
  const primaryBatchCode = product.variants[0]?.batches[0]?.batchCode;
  const [activeIndex, setActiveIndex] = useState(0);
  const stageRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId: number | null = null;

    const updateActiveStage = () => {
      rafId = null;
      const nodes = stageRefs.current;
      if (nodes.length === 0) return;

      const atPageBottom =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 40;
      if (atPageBottom) {
        const lastEl = nodes[nodes.length - 1];
        if (lastEl && lastEl.getBoundingClientRect().top < window.innerHeight) {
          setActiveIndex(nodes.length - 1);
          return;
        }
      }

      const focusY = window.innerHeight * 0.42;
      let bestIdx = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const centerY = rect.top + rect.height / 2;
        const dist = Math.abs(centerY - focusY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      setActiveIndex(bestIdx);
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveStage);
    };

    updateActiveStage();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const current = stages[activeIndex] ?? stages[0]!;

  function scrollToStage(idx: number) {
    setActiveIndex(idx);
    const el = stageRefs.current[idx];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  return (
    <section
      aria-labelledby="product-soil-timeline-heading"
      className="mt-16 border-t border-frf-forest/12 pt-14"
    >
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
            From First Rain to Life
          </p>
          <h2
            id="product-soil-timeline-heading"
            className="mt-2 font-heading text-2xl font-bold leading-tight text-frf-forest sm:text-3xl"
          >
            How we bring {product.title} to your home
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {primaryBatchCode && (
            <Link
              href={`/batch/${encodeURIComponent(primaryBatchCode)}`}
              className="inline-flex min-h-10 items-center rounded-full border border-frf-forest/20 bg-white px-4 font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              Inspect Batch {primaryBatchCode}
            </Link>
          )}
          <Link
            href="/our-villages"
            className="inline-flex min-h-10 items-center font-semibold text-frf-terracotta underline-offset-4 hover:underline"
          >
            Our Village Story →
          </Link>
        </div>
      </div>

      <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-14">
        {/* Desktop Sticky Editorial Frame + Clickable Stage Rail */}
        <div className="hidden lg:sticky lg:top-24 lg:col-span-5 lg:block">
          <div className="overflow-hidden rounded-3xl border border-frf-forest/12 bg-white shadow-[0_18px_50px_-24px_rgba(30,63,50,0.22)]">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-frf-cream">
              {stages.map((stage, idx) => (
                <div
                  key={stage.id}
                  aria-hidden={idx !== activeIndex}
                  className={`absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none ${
                    idx === activeIndex ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                >
                  <Image
                    src={stage.image}
                    alt={stage.imageAlt}
                    fill
                    sizes="42vw"
                    className="object-cover"
                  />
                </div>
              ))}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-frf-forest-deep/85 via-frf-forest-deep/35 to-transparent p-5 text-frf-cream">
                <p className="font-mono text-[11px] font-bold tracking-[0.2em] text-frf-ochre">
                  STAGE {current.number} OF 0{stages.length}
                </p>
                <p className="mt-1 font-accent text-sm italic text-frf-cream/95">
                  {current.caption}
                </p>
              </div>
            </div>

            <nav
              aria-label={`From First Rain to Life stages for ${product.title}`}
              className="divide-y divide-frf-forest/8 px-5 py-2"
            >
              {stages.map((stage, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => scrollToStage(idx)}
                    aria-current={active ? 'step' : undefined}
                    className={`flex w-full items-center justify-between py-2.5 text-left text-xs transition-colors ${
                      active
                        ? 'font-bold text-frf-forest'
                        : 'font-medium text-frf-forest/55 hover:text-frf-terracotta'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <span
                        className={`font-mono text-[11px] ${
                          active ? 'text-frf-terracotta' : 'text-frf-forest/40'
                        }`}
                      >
                        {stage.number}
                      </span>
                      <span>{stage.label}</span>
                    </span>
                    <span
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        active ? 'w-6 bg-frf-terracotta' : 'w-1.5 bg-frf-forest/15'
                      }`}
                    />
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Vertical Connected Timeline Chapters */}
        <ol className="relative space-y-8 lg:col-span-7 lg:space-y-12">
          {stages.map((stage, idx) => {
            const Icon = stage.icon;
            const isActive = idx === activeIndex;
            const isLast = idx === stages.length - 1;
            return (
              <li
                key={stage.id}
                ref={(el) => {
                  stageRefs.current[idx] = el;
                }}
                data-stage-index={idx}
                className="relative sm:pl-14"
              >
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="absolute left-5 top-16 -bottom-14 hidden w-px bg-frf-forest/15 sm:block lg:-bottom-[4.5rem]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Highlight stage ${stage.number}: ${stage.label}`}
                  className={`absolute left-0 top-6 z-10 hidden h-10 w-10 items-center justify-center rounded-full border text-xs font-bold transition-colors sm:flex ${
                    isActive
                      ? 'border-frf-terracotta bg-frf-forest text-frf-cream shadow-xs'
                      : 'border-frf-forest/15 bg-white text-frf-forest/70 hover:border-frf-terracotta/50'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>

                <article
                  onClick={() => setActiveIndex(idx)}
                  className={`cursor-pointer rounded-3xl border p-5 transition-colors sm:p-7 ${
                    isActive
                      ? 'border-frf-terracotta/30 bg-white shadow-[0_12px_32px_-20px_rgba(30,63,50,0.2)]'
                      : 'border-frf-forest/10 bg-white/85 hover:border-frf-forest/20'
                  }`}
                >
                  <div className="relative mb-5 aspect-[4/3] w-full overflow-hidden rounded-2xl bg-frf-cream lg:hidden">
                    <Image
                      src={stage.image}
                      alt={stage.imageAlt}
                      fill
                      sizes="92vw"
                      className="object-cover object-center"
                    />
                  </div>

                  <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.18em] text-frf-terracotta">
                    <span className="font-mono">{stage.number}</span>
                    <span className="h-px w-5 bg-frf-terracotta/40" />
                    <span>{stage.label}</span>
                  </div>

                  <h3 className="mt-2.5 font-heading text-xl font-bold leading-snug text-frf-forest sm:text-2xl">
                    {stage.title}
                  </h3>

                  <p className="mt-3 text-sm leading-relaxed text-frf-forest/80 sm:text-[15px]">
                    {stage.narrative}
                  </p>

                  <div className="mt-5 rounded-2xl border border-frf-forest/8 bg-frf-cream/55 px-4 py-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-frf-sage">
                      Why this stage matters
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-frf-forest/85 sm:text-sm">
                      {stage.whyItMatters}
                    </p>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
