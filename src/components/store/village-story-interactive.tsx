'use client';

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Flame,
  HeartHandshake,
  Leaf,
  MapPin,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Sparkles,
  Sprout,
  Sun,
  XCircle,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

export interface PublicVillagePartner {
  id: string;
  slug: string;
  businessName: string;
  village: string;
  district: string;
  state: string;
  originStory: string | null;
  heroImageUrl: string | null;
}

const JOURNEY_STEPS = [
  {
    id: 'grown',
    stepNumber: '01',
    shortLabel: 'Grown in the Village',
    title: 'Grown by Village Farming Families',
    icon: Sprout,
    whatHappens:
      'We partner directly with village farmers and family kitchens who grow and prepare food the way their parents taught them — in small seasonal harvests.',
    whyItMatters:
      'Your food comes from known hands and real soil, not mixed together from hundreds of anonymous wholesale bags.',
    neverDo: 'We never buy unnamed bulk stock from middlemen or wholesale mandis.',
  },
  {
    id: 'crafted',
    stepNumber: '02',
    shortLabel: 'Made the Old Way',
    title: 'Traditional Methods, Zero Shortcuts',
    icon: Flame,
    whatHappens:
      'Milk is cultured into curd before churning ghee, seeds are pressed slowly on wooden mills, and spices are sun-dried before grinding.',
    whyItMatters:
      'Slow, gentle preparation keeps the natural aroma, color, and rich taste that fast factory machines burn away.',
    neverDo: 'We never add artificial colors, cheap fillers, or chemical preservatives.',
  },
  {
    id: 'packed',
    stepNumber: '03',
    shortLabel: 'Packed Fresh',
    title: 'Small Batches With Honest Dates',
    icon: PackageCheck,
    whatHappens:
      'Every harvest is packed in small batches right after preparation, checked for cleanliness and freshness, and printed with its real batch code.',
    whyItMatters:
      'You receive fresh food from the current harvest — not a jar that sat in a warehouse for eight months.',
    neverDo: 'We never hide behind vague packing dates or ship near-expiry stock.',
  },
  {
    id: 'home',
    stepNumber: '04',
    shortLabel: 'To Your Kitchen',
    title: 'Delivered Safely, Backed by Our Word',
    icon: HeartHandshake,
    whatHappens:
      'Glass jars are cushioned carefully for pan-India delivery, and families abroad receive fresh orders through our weekly Friday dispatch.',
    whyItMatters:
      'Scan the QR code on the pack anytime to see where it came from. If a jar ever breaks in transit, we replace or refund it within 48 hours.',
    neverDo: 'We never leave you chasing bots or automated excuses if something goes wrong.',
  },
] as const;

const BRAND_PILLARS = [
  {
    id: 'traditional',
    name: 'Traditional Foods',
    tagline: 'Recipes our grandmothers trusted.',
    icon: Flame,
    description:
      'Everyday staples made slowly using time-tested village techniques — cultured cow ghee, cold-pressed oils, sun-dried spices, and homemade pickles.',
    howWeCheck: 'Every batch is tasted, smelled, and checked for purity before it is sealed.',
    categories: [
      { label: 'Ghee & Traditional Dairy', href: '/collections/ghee-and-dairy' },
      { label: 'Cold-Pressed Oils', href: '/collections/cold-pressed-oils' },
      { label: 'Spices, Masalas & Podis', href: '/collections/spices-and-masalas' },
      { label: 'Traditional Pickles & Chutneys', href: '/collections/pickles-and-chutneys' },
    ],
  },
  {
    id: 'harvest',
    name: 'Farm Harvest',
    tagline: 'Picked in season, never rushed.',
    icon: Sun,
    description:
      'Real crops follow the rain and the sun. We bring you unpolished millets, traditional flours, grains, and seasonal farm produce when they are naturally at their best.',
    howWeCheck: 'We list seasonal foods only while the harvest lasts — never year-round factory stock.',
    categories: [
      { label: 'Millets, Grains & Pulses', href: '/collections/grains-and-millets' },
      { label: 'Traditional Flours & Mixes', href: '/collections/flours-and-food-mixes' },
      { label: 'Fresh Farm Produce', href: '/collections/fresh-farm-produce' },
      { label: 'Seasonal Harvests', href: '/seasonal' },
    ],
  },
  {
    id: 'nature',
    name: "Nature's Goodness",
    tagline: 'Simple, clean ingredients — nothing hidden.',
    icon: Leaf,
    description:
      'Minimally processed foods straight from nature: wild & farm honey, natural jaggery, sun-dried leaf powders like moringa, and wholesome nuts and seeds.',
    howWeCheck: 'Plain ingredient lists you can read out loud — with zero fake labels or unproven claims.',
    categories: [
      { label: 'Natural Sweeteners & Honey', href: '/collections/natural-sweeteners' },
      { label: 'Herbal & Leaf Powders', href: '/collections/herbal-and-leaf-powders' },
      { label: 'Nuts, Seeds & Dry Fruits', href: '/collections/nuts-seeds-and-dry-fruits' },
      { label: 'Coffee, Tea & Infusions', href: '/collections/coffee-tea-and-infusions' },
    ],
  },
] as const;

const PACK_LABEL_SPOTS = [
  {
    id: 'village',
    badge: '1. Village Origin',
    sampleValue: 'Partner Village · India',
    heading: 'Know the real place your food came from',
    explanation:
      'Instead of a generic "Packed in India" stamp, we share the village and state where your batch was sourced and prepared.',
  },
  {
    id: 'date',
    badge: '2. Harvest & Batch Date',
    sampleValue: 'Small Batch · Fresh Run',
    heading: 'See how fresh your jar actually is',
    explanation:
      'Every pack carries its batch code and harvest/packing date so you know it was made recently — and older batches are never mixed in.',
  },
  {
    id: 'method',
    badge: '3. How It Was Made',
    sampleValue: 'Slow-Crafted · No Additives',
    heading: 'Plain words, never marketing buzzwords',
    explanation:
      'We tell you plainly how the food was prepared — like curd-churned, wood-pressed, or sun-dried — without throwing around unproven claims.',
  },
  {
    id: 'qr',
    badge: '4. Scannable QR Code',
    sampleValue: 'Scan to Verify Batch',
    heading: 'Check the full story in 5 seconds',
    explanation:
      'Point your phone camera at the QR code on the label to view the batch page, producer details, FSSAI license, and best-before date.',
  },
] as const;

const HONEST_QA = [
  {
    q: 'How is First Rain Farms different from an online grocery store?',
    a: 'Online grocery apps stock hundreds of factory brands sourced through distributors. We work directly with village farmers and traditional food makers, pack in small fresh batches, and put the real origin and batch history on every pack.',
  },
  {
    q: 'Are all your products certified organic or A2?',
    a: 'No — and we believe in being 100% honest about that. We never write "organic", "A2", or "chemical-free" on a product unless there is verified proof behind that specific batch. Instead, we tell you clearly who made it, where it came from, and how it was prepared.',
  },
  {
    q: 'Why do some products go out of stock between seasons?',
    a: 'Real farm foods follow nature, not factory schedules. When a village harvest finishes, we wait for the next true harvest instead of buying mixed market stock just to keep a button in stock.',
  },
  {
    q: 'How do farmers benefit when I order here?',
    a: 'By skipping multiple middlemen, village producers earn fair, dependable pay for their craft while First Rain Farms takes care of safe packaging, quality checks, and doorstep shipping.',
  },
] as const;

export function VillageStoryInteractive({
  partners,
}: {
  partners: PublicVillagePartner[];
}) {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [activePillarId, setActivePillarId] = useState<(typeof BRAND_PILLARS)[number]['id']>(
    'traditional',
  );
  const [activeLabelSpot, setActiveLabelSpot] = useState<(typeof PACK_LABEL_SPOTS)[number]['id']>(
    'village',
  );
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(partners[0]?.id ?? '');
  const [openQaIdx, setOpenQaIdx] = useState<number>(0);

  const activeStep = JOURNEY_STEPS[activeStepIdx] ?? JOURNEY_STEPS[0];
  const StepIcon = activeStep.icon;

  const activePillar =
    BRAND_PILLARS.find((p) => p.id === activePillarId) ?? BRAND_PILLARS[0];
  const PillarIcon = activePillar.icon;

  const activeSpot =
    PACK_LABEL_SPOTS.find((s) => s.id === activeLabelSpot) ?? PACK_LABEL_SPOTS[0];

  const selectedPartner =
    partners.find((p) => p.id === selectedPartnerId) ?? partners[0] ?? null;

  return (
    <div className="space-y-14 sm:space-y-16">
      {/* 1. INTERACTIVE 4-STEP FARM-TO-KITCHEN JOURNEY */}
      <section aria-labelledby="village-journey-heading">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
            Step by Step
          </p>
          <h2
            id="village-journey-heading"
            className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl"
          >
            How Your Food Travels From Village to Kitchen
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
            Tap any step below to see what happens behind every jar and pouch — and the shortcuts we
            refuse to take.
          </p>
        </div>

        {/* Interactive Step Pills */}
        <div
          role="tablist"
          aria-label="Farm to kitchen steps"
          className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
        >
          {JOURNEY_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const isActive = idx === activeStepIdx;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveStepIdx(idx)}
                className={`flex min-h-14 flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition-all ${
                  isActive
                    ? 'border-frf-forest bg-frf-forest text-white shadow-sm'
                    : 'border-frf-forest/15 bg-white text-frf-forest hover:border-frf-terracotta/60 hover:bg-frf-cream/50'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      isActive ? 'text-frf-ochre' : 'text-frf-terracotta'
                    }`}
                  >
                    STEP {step.stepNumber}
                  </span>
                  <Icon
                    className={`h-4 w-4 ${isActive ? 'text-frf-cream' : 'text-frf-terracotta'}`}
                  />
                </div>
                <span className="mt-2 text-xs font-bold leading-snug sm:text-sm">
                  {step.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Progress Bar */}
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-frf-forest/10">
          <div
            className="h-full rounded-full bg-frf-terracotta transition-all duration-300"
            style={{ width: `${((activeStepIdx + 1) / JOURNEY_STEPS.length) * 100}%` }}
          />
        </div>

        {/* Active Step Detail Card */}
        <div
          role="tabpanel"
          className="mt-4 rounded-3xl border border-frf-forest/12 bg-white p-6 shadow-xs sm:p-8"
        >
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full bg-frf-cream px-3 py-1 text-xs font-bold text-frf-terracotta">
                <StepIcon className="h-4 w-4" />
                Step {activeStep.stepNumber} of {JOURNEY_STEPS.length}
              </div>
              <h3 className="mt-3 font-heading text-xl font-bold text-frf-forest sm:text-2xl">
                {activeStep.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/80 sm:text-[15px]">
                {activeStep.whatHappens}
              </p>

              <div className="mt-5 flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={activeStepIdx === 0}
                  onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={activeStepIdx === JOURNEY_STEPS.length - 1}
                  onClick={() =>
                    setActiveStepIdx((i) => Math.min(JOURNEY_STEPS.length - 1, i + 1))
                  }
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-frf-forest px-4 text-xs font-semibold text-white transition hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next Step
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-2xl border border-frf-sage/25 bg-frf-cream/65 p-4">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-forest">
                  <CheckCircle2 className="h-4 w-4 text-frf-sage" />
                  Why it matters for your family
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/80 sm:text-sm">
                  {activeStep.whyItMatters}
                </p>
              </div>
              <div className="rounded-2xl border border-frf-terracotta/20 bg-white p-4">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-terracotta">
                  <XCircle className="h-4 w-4" />
                  What we never do
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/75 sm:text-sm">
                  {activeStep.neverDo}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. INTERACTIVE THREE BRAND PILLARS */}
      <section aria-labelledby="pillars-heading">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
            What We Make &amp; Source
          </p>
          <h2
            id="pillars-heading"
            className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl"
          >
            Built Around Three Simple Roots
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
            Choose a root below to see the kinds of foods we bring from village homes and farms.
          </p>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {BRAND_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            const active = pillar.id === activePillar.id;
            return (
              <button
                key={pillar.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActivePillarId(pillar.id)}
                className={`flex min-h-24 flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                  active
                    ? 'border-frf-terracotta bg-[#F4EEE1] shadow-xs ring-2 ring-frf-terracotta/20'
                    : 'border-frf-forest/12 bg-white hover:border-frf-terracotta/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                      active
                        ? 'bg-frf-forest text-frf-cream'
                        : 'bg-frf-cream text-frf-terracotta'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  {active && (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-frf-terracotta">
                      Selected
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <p className="font-heading text-base font-bold text-frf-forest">{pillar.name}</p>
                  <p className="mt-0.5 text-xs text-frf-forest/70">{pillar.tagline}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-3xl border border-frf-forest/12 bg-white p-6 shadow-xs sm:p-8">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                <PillarIcon className="h-4 w-4" />
                {activePillar.name}
              </div>
              <h3 className="mt-2 font-heading text-xl font-bold text-frf-forest">
                {activePillar.tagline}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-frf-forest/80">
                {activePillar.description}
              </p>
              <p className="mt-3 inline-flex items-start gap-2 rounded-xl bg-frf-cream/70 px-3.5 py-2.5 text-xs font-medium text-frf-forest">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-frf-sage" />
                <span>{activePillar.howWeCheck}</span>
              </p>
            </div>

            <div className="lg:col-span-6">
              <p className="text-xs font-bold uppercase tracking-wider text-frf-forest/60">
                Browse in this root
              </p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {activePillar.categories.map((cat) => (
                  <Link
                    key={cat.href}
                    href={cat.href}
                    className="group flex min-h-12 items-center justify-between gap-2 rounded-xl border border-frf-forest/12 bg-frf-ivory/70 px-4 py-3 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:bg-white hover:text-frf-terracotta"
                  >
                    <span>{cat.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. INTERACTIVE PACK LABEL & QR EXPLORER */}
      <section
        aria-labelledby="pack-label-heading"
        className="overflow-hidden rounded-3xl border border-frf-forest/12 bg-[#F4EEE1] p-6 sm:p-8 lg:p-10"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          {/* Left: Interactive Mock Pack Label */}
          <div className="lg:col-span-6">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
              Tap the Label
            </p>
            <h2
              id="pack-label-heading"
              className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl"
            >
              Read What’s Printed on Every Pack
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
              You shouldn’t have to guess where your food came from. Tap any part of the label to
              see what we print on every First Rain Farms jar and pouch.
            </p>

            <div className="mt-6 rounded-2xl border-2 border-frf-forest/15 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-frf-forest/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <Image
                    src="/brand/logos/logo-circular-icon.webp"
                    alt="First Rain Farms seal"
                    width={36}
                    height={36}
                    className="h-9 w-9"
                  />
                  <div>
                    <p className="font-heading text-sm font-bold text-frf-forest">
                      First Rain Farms
                    </p>
                    <p className="font-accent text-[11px] italic text-frf-terracotta">
                      Life Grows Here, Naturally.
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-frf-cream px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-frf-forest">
                  Small Batch
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {PACK_LABEL_SPOTS.map((spot) => {
                  const selected = spot.id === activeSpot.id;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveLabelSpot(spot.id)}
                      className={`flex min-h-16 flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-frf-terracotta bg-frf-forest text-white shadow-xs'
                          : 'border-dashed border-frf-forest/25 bg-frf-cream/40 text-frf-forest hover:border-frf-terracotta hover:bg-frf-cream'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-bold ${
                          selected ? 'text-frf-ochre' : 'text-frf-terracotta'
                        }`}
                      >
                        {spot.badge}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
                        {spot.id === 'qr' && <QrCode className="h-3.5 w-3.5 shrink-0" />}
                        {spot.sampleValue}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Live Plain-English Explanation Card */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-frf-forest/12 bg-white p-6 shadow-xs sm:p-7">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-frf-cream px-3 py-1 text-xs font-bold text-frf-terracotta">
                <Sparkles className="h-3.5 w-3.5 text-frf-ochre" />
                {activeSpot.badge}
              </span>
              <h3 className="mt-3 font-heading text-xl font-bold text-frf-forest">
                {activeSpot.heading}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/80">
                {activeSpot.explanation}
              </p>

              <div className="mt-6 flex flex-wrap gap-3 border-t border-frf-forest/10 pt-5">
                <Link
                  href="/track"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-frf-forest px-5 text-xs font-semibold text-white transition hover:bg-frf-terracotta"
                >
                  <QrCode className="h-4 w-4" />
                  Track a Pack or Order
                </Link>
                <Link
                  href="/shop"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta"
                >
                  Browse Fresh Harvests
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. DYNAMIC PARTNER VILLAGES (LIVE FROM SUPABASE — ZERO FAKE VILLAGES) */}
      <section aria-labelledby="partners-heading">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
            Real People, Real Places
          </p>
          <h2
            id="partners-heading"
            className="mt-1.5 font-heading text-2xl font-bold text-frf-forest sm:text-3xl"
          >
            {partners.length > 0
              ? 'Meet Our Partner Villages & Makers'
              : 'Growing One Trusted Village at a Time'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-frf-forest/75">
            {partners.length > 0
              ? 'Every producer below is actively verified and partnered directly with First Rain Farms.'
              : 'We don’t invent fake farm names to fill a page. We onboard each village family slowly after visiting in person, tasting their food, and checking every safety standard.'}
          </p>
        </div>

        {partners.length > 0 && selectedPartner ? (
          <div className="mt-6 space-y-4">
            {partners.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {partners.map((partner) => {
                  const active = partner.id === selectedPartner.id;
                  return (
                    <button
                      key={partner.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedPartnerId(partner.id)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
                        active
                          ? 'border-frf-forest bg-frf-forest text-white'
                          : 'border-frf-forest/20 bg-white text-frf-forest hover:border-frf-terracotta'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {partner.village}, {partner.state}
                    </button>
                  );
                })}
              </div>
            )}

            <article className="overflow-hidden rounded-3xl border border-frf-forest/12 bg-white shadow-xs">
              <div className="grid lg:grid-cols-12">
                {selectedPartner.heroImageUrl && (
                  <div className="relative aspect-[16/10] lg:col-span-5 lg:aspect-auto">
                    <Image
                      src={selectedPartner.heroImageUrl}
                      alt={`${selectedPartner.businessName} in ${selectedPartner.village}`}
                      fill
                      sizes="(max-width: 1024px) 100vw, 40vw"
                      className="object-cover"
                    />
                  </div>
                )}
                <div
                  className={`p-6 sm:p-8 ${
                    selectedPartner.heroImageUrl ? 'lg:col-span-7' : 'lg:col-span-12'
                  }`}
                >
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                    <MapPin className="h-3.5 w-3.5" />
                    {selectedPartner.village} · {selectedPartner.district}, {selectedPartner.state}
                  </p>
                  <h3 className="mt-2 font-heading text-2xl font-bold text-frf-forest">
                    {selectedPartner.businessName}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
                    {selectedPartner.originStory ||
                      'A verified village producer preparing small-batch traditional foods exclusively for First Rain Farms families.'}
                  </p>
                  <div className="mt-5">
                    <Link
                      href="/shop"
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-frf-forest px-5 text-xs font-semibold text-white transition hover:bg-frf-terracotta"
                    >
                      Shop Harvests From Our Partners
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </article>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                num: '01',
                title: 'Visit the Village',
                body: 'We meet the farming family or village kitchen in person before listing a single jar.',
              },
              {
                num: '02',
                title: 'Check the Craft',
                body: 'We verify traditional preparation, clean handling, and valid FSSAI food safety registration.',
              },
              {
                num: '03',
                title: 'Fair Direct Pay',
                body: 'Farmers and village makers receive honest, direct pay without layers of middlemen.',
              },
              {
                num: '04',
                title: 'Share Their Story',
                body: 'Once live, their real village and harvest dates appear right here and on every pack.',
              },
            ].map((item) => (
              <div
                key={item.num}
                className="rounded-2xl border border-frf-forest/12 bg-white p-5 shadow-2xs"
              >
                <span className="font-mono text-xs font-bold text-frf-terracotta">{item.num}</span>
                <h3 className="mt-2 font-heading text-base font-bold text-frf-forest">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/75">{item.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. HONEST PLAIN-ENGLISH Q&A */}
      <section
        aria-labelledby="honest-qa-heading"
        className="rounded-3xl border border-frf-forest/12 bg-white p-6 shadow-2xs sm:p-8"
      >
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
              Honest Answers
            </p>
            <h2
              id="honest-qa-heading"
              className="mt-1.5 font-heading text-2xl font-bold text-frf-forest"
            >
              Questions People Ask Us Most
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-frf-forest/70">
              Straightforward answers — no marketing fluff.
            </p>
            <Link
              href="/contact"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-frf-terracotta hover:text-frf-forest"
            >
              Know a village farmer we should meet? Talk to us
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-frf-forest/10 lg:col-span-8">
            {HONEST_QA.map((item, idx) => {
              const isOpen = openQaIdx === idx;
              return (
                <div key={item.q} className="py-4 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenQaIdx(isOpen ? -1 : idx)}
                    className="flex min-h-11 w-full items-center justify-between gap-4 text-left text-sm font-bold text-frf-forest hover:text-frf-terracotta"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-frf-terracotta transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 pr-6 text-sm leading-relaxed text-frf-forest/75">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
