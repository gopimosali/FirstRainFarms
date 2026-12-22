'use client';

import { Flame, HeartHandshake, PackageCheck, Sprout, Sun } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

interface JourneyStage {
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

const STAGES: JourneyStage[] = [
  {
    id: 'stage-soil',
    number: '01',
    label: 'Soil & Season',
    title: 'Waiting for the rain, never rushing the crop',
    narrative:
      'Every traditional Indian crop belongs to a soil and a season. From monsoon-fed millets to winter turmeric rhizomes and summer raw mangoes, the rhythm of the village calendar sets the harvest — never a factory quota.',
    whyItMatters:
      'Crops harvested in their natural season carry deeper aroma, richer colour, and authentic flavour without artificial ripening or heavy processing.',
    image: '/brand/story/village-first-rain-hero-v2.webp',
    imageAlt: 'First monsoon rain falling from layered clouds over Indian village farmland and wet terracotta soil',
    caption: 'Natural rain-fed and seasonal growing cycles set the pace of every harvest.',
    icon: Sun,
  },
  {
    id: 'stage-harvest',
    number: '02',
    label: 'Village Harvest',
    title: 'Gathered in small plots by families we know',
    narrative:
      'Rather than buying anonymous mixed lots from large wholesale mandis, we source directly from verified village farming families and local producer kitchens. Each harvest stays separated by origin and date.',
    whyItMatters:
      'Keeping harvests single-source means nothing gets diluted with lower-grade stock, and every jar can be traced back to where it actually grew.',
    image: '/brand/story/village-lane-harvest.webp',
    imageAlt:
      'Old Indian village veranda houses under neem trees with a wooden cart of woven harvest baskets and villagers walking toward green fields',
    caption: 'Direct relationships replace layers of anonymous traders and brokers.',
    icon: Sprout,
  },
  {
    id: 'stage-craft',
    number: '03',
    label: 'Traditional Preparation',
    title: 'Slow village craft instead of high-heat machines',
    narrative:
      'Good food takes patience. Culturing whole milk into curd before churning ghee, pressing oilseeds slowly at low temperatures, sun-curing whole spices on woven mats, and stone-milling grains preserve what industrial refining strips away.',
    whyItMatters:
      'Low-heat, small-batch preparation protects delicate natural oils, aroma, and texture — with zero synthetic colours, bleaching agents, or preservatives.',
    image: '/brand/story/traditional-craft-preparation.webp',
    imageAlt: 'Weathered hands spreading sun-dried turmeric and red chillies on a woven bamboo mat',
    caption: 'Sun-drying, wooden pressing, and slow churning honour generations of food wisdom.',
    icon: Flame,
  },
  {
    id: 'stage-packing',
    number: '04',
    label: 'Small-Batch Packing',
    title: 'Sealed fresh with an honest date and batch code',
    narrative:
      'Every batch is inspected for cleanliness, aroma, and active FSSAI compliance before it is packed in glass jars or moisture-safe pouches. Each pack receives a unique batch code recording its origin, harvest window, and best-before date.',
    whyItMatters:
      'You never receive stale stock sitting in a dark warehouse. Our oldest-fresh-first dispatch ensures every family gets food from a recent harvest run.',
    image: '/brand/banners/category-ghee-oils-spices.webp',
    imageAlt: 'Cloth-tied glass jar of golden ghee, cold-pressed oil bottle, and terracotta bowls of spices',
    caption: 'Every pack records when it was harvested and packed — scannable in seconds.',
    icon: PackageCheck,
  },
  {
    id: 'stage-delivery',
    number: '05',
    label: 'Safe Delivery',
    title: 'Cushioned for Indian roads and Friday flights abroad',
    narrative:
      'Glass jars are wrapped in protective eco-cushioning for pan-India shipping, while international orders are freshly packed and consolidated every Friday for families in the US, UK, Canada, UAE, and Singapore.',
    whyItMatters:
      'Real village food should reach your dining table intact and fragrant — backed by our straightforward 48-hour replacement or refund promise if transit ever damages a jar.',
    image: '/brand/banners/category-millets-produce-pickles.webp',
    imageAlt: 'Unpolished millets, fresh produce, mangoes, and a sealed jar of traditional village pickle',
    caption: 'Thoughtful packing bridges Indian village kitchens with homes across the world.',
    icon: HeartHandshake,
  },
];

export function SoilToKitchenJourney() {
  const [activeIndex, setActiveIndex] = useState(0);
  const stageRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idxAttr = entry.target.getAttribute('data-stage-index');
            if (idxAttr !== null) {
              const parsed = Number(idxAttr);
              if (!Number.isNaN(parsed)) setActiveIndex(parsed);
            }
          }
        }
      },
      {
        rootMargin: '-32% 0px -48% 0px',
        threshold: 0.1,
      },
    );

    for (const el of stageRefs.current) {
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  const current = STAGES[activeIndex] ?? STAGES[0]!;

  function scrollToStage(idx: number) {
    setActiveIndex(idx);
    const el = stageRefs.current[idx];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-14">
      {/* Desktop Sticky Editorial Frame */}
      <div className="hidden lg:sticky lg:top-24 lg:col-span-5 lg:block">
        <div className="overflow-hidden rounded-3xl border border-frf-forest/12 bg-white shadow-[0_18px_50px_-24px_rgba(30,63,50,0.22)]">
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-frf-cream">
            {STAGES.map((stage, idx) => (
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
                STAGE {current.number} OF 0{STAGES.length}
              </p>
              <p className="mt-1 font-accent text-sm italic text-frf-cream/95">
                {current.caption}
              </p>
            </div>
          </div>

          {/* Subtle Clickable Stage Index Rail */}
          <nav aria-label="Soil to kitchen stages" className="divide-y divide-frf-forest/8 px-5 py-2">
            {STAGES.map((stage, idx) => {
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

      {/* Natural Scrolling Editorial Chapters (Always Visible — Zero Click Gates) */}
      <ol className="relative space-y-10 lg:col-span-7 lg:space-y-14">
        <span
          aria-hidden="true"
          className="absolute left-5 top-6 bottom-6 hidden w-px bg-frf-forest/12 sm:block"
        />

        {STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          const isActive = idx === activeIndex;
          return (
            <li
              key={stage.id}
              ref={(el) => {
                stageRefs.current[idx] = el;
              }}
              data-stage-index={idx}
              className="relative sm:pl-14"
            >
              {/* Timeline Milestone Marker */}
              <span
                aria-hidden="true"
                className={`hidden sm:flex absolute left-0 top-1 h-10 w-10 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                  isActive
                    ? 'border-frf-terracotta bg-frf-forest text-frf-cream shadow-xs'
                    : 'border-frf-forest/15 bg-white text-frf-forest/70'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>

              <article
                className={`rounded-3xl border p-5 transition-colors sm:p-7 ${
                  isActive
                    ? 'border-frf-terracotta/30 bg-white shadow-[0_12px_32px_-20px_rgba(30,63,50,0.2)]'
                    : 'border-frf-forest/10 bg-white/85'
                }`}
              >
                {/* Mobile Editorial Photo Inline */}
                <div className="relative mb-5 aspect-[16/10] w-full overflow-hidden rounded-2xl bg-frf-cream lg:hidden">
                  <Image
                    src={stage.image}
                    alt={stage.imageAlt}
                    fill
                    sizes="92vw"
                    className="object-cover"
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
  );
}
