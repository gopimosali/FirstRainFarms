'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Flame,
  Gift,
  Globe,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Sprout,
  X,
} from 'lucide-react';
import { useState } from 'react';

const CRAFT_STEPS = [
  {
    step: '01',
    icon: Sprout,
    title: 'Single-Village Sourcing',
    detail:
      'We work directly with verified Indian village farming families — never buying mixed bulk stock from anonymous wholesale markets.',
  },
  {
    step: '02',
    icon: Flame,
    title: 'Traditional Craft Methods',
    detail:
      'Whole-curd Bilona hand-churned ghee, cold-pressed wooden ghani oils (<42°C), sun-dried spices, and unpolished millets.',
  },
  {
    step: '03',
    icon: PackageCheck,
    title: 'Small-Batch Fresh Packing',
    detail:
      'Packed fresh per harvest run in glass jars for India and leak-proof food-grade export tins for international flights.',
  },
  {
    step: '04',
    icon: QrCode,
    title: 'FSSAI & QR Batch Proof',
    detail:
      'Every jar prints its exact harvest date, village producer, and a scannable QR code linking to its batch & lab record.',
  },
  {
    step: '05',
    icon: ShieldCheck,
    title: 'Safe Delivery Promise',
    detail:
      'Cushioned eco-packing with a 24-hour replacement promise (depending on product) across India, plus consolidated Friday air dispatch worldwide.',
  },
];

const COMPARISON_ROWS = [
  {
    feature: 'Source Transparency',
    frf: 'Named village & farmer collective on every pack',
    market: 'Anonymous blended bulk supply',
  },
  {
    feature: 'Processing Method',
    frf: 'Bilona curd-churned, wood-pressed <42°C, sun-cured',
    market: 'High-heat refining & cream separation',
  },
  {
    feature: 'Freshness & Traceability',
    frf: 'Exact harvest date & scannable QR batch certificate',
    market: 'Only factory packaging date',
  },
  {
    feature: 'Additives & Preservatives',
    frf: 'Zero preservatives, colors, or anti-caking agents',
    market: 'Often bleached, deodorized, or stabilized',
  },
  {
    feature: 'Farmer Compensation',
    frf: 'Direct fair payout with middlemen removed',
    market: 'Multiple broker markups',
  },
];

const BUYER_FAQS = [
  {
    q: 'How fresh is each jar and how does the QR code work?',
    a: 'Every batch is allocated strictly by First-Expired-First-Out (FEFO) with a minimum shippable freshness window. Scanning the QR code on your label opens the exact harvest date, village origin, FSSAI license, and batch record.',
  },
  {
    q: 'What if a glass jar breaks or leaks in transit?',
    a: 'We pack fragile jars and fresh produce in protective eco-sleeves. If anything arrives damaged or compromised, share a quick photo within 24 hours of delivery — depending on the product, we arrange a replacement, wallet credit, or refund.',
  },
  {
    q: 'How does Weekly Friday International Shipping work?',
    a: 'Place your international order by Wednesday 11:59 PM IST. We consolidate all weekly export orders at our hub, pack export-grade tins & pouches (60–90+ days freshness), and dispatch every Friday to the US, UK, Canada, UAE & Singapore with 0% Indian GST under LUT.',
  },
  {
    q: 'Why is First Rain Farms prepaid-only?',
    a: 'Because we pack fresh, delicate village food in small batches, prepaid checkout (UPI, Cards, Netbanking, Wallet) prevents return-to-origin spoilage and keeps prices fair for both families and farmers.',
  },
];

export interface LiveBatchRow {
  batchCode: string;
  productTitle: string;
  village: string;
  harvestDate: string;
}

export function FarmProcessGuide({ liveBatches }: { liveBatches: LiveBatchRow[] }) {
  const [openFaq, setOpenFaq] = useState<number>(0);

  return (
    <div className="space-y-12 pb-14">
      {/* 1. STRUCTURED 5-STEP FARM-TO-KITCHEN INFORMATION STRIP */}
      <section className="border-y border-frf-forest/10 bg-white py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                Complete Transparency
              </p>
              <h2 className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                How Every Harvest Reaches Your Kitchen
              </h2>
            </div>
            <Link
              href="/our-villages"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-terracotta hover:text-frf-forest"
            >
              Meet our village partners
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {CRAFT_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="flex flex-col rounded-xl border border-frf-forest/10 bg-frf-ivory/75 p-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-frf-forest/35">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-3.5 font-heading text-sm font-bold text-frf-forest">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/75">{item.detail}</p>
                </div>
              );
            })}
          </div>

          {/* Live Traceable Batches Strip */}
          {liveBatches.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-frf-forest/10 bg-frf-cream/50 px-4 py-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-frf-forest">
                <QrCode className="h-4 w-4 text-frf-terracotta" />
                Verify Live Batches:
              </span>
              {liveBatches.map((b) => (
                <Link
                  key={b.batchCode}
                  href={`/batch/${b.batchCode}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-frf-forest/15 bg-white px-2.5 py-1 text-[11px] font-medium text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
                >
                  <span className="font-mono font-bold text-frf-terracotta">{b.batchCode}</span>
                  <span className="hidden text-frf-forest/65 sm:inline">
                    · {b.village} ({b.harvestDate})
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. DIRECT HARVEST COMPARISON + COMMERCE SPOTLIGHT CARDS (COMBOS & GLOBAL SHIPPING) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Informative Side-by-Side Comparison */}
          <div className="rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs sm:p-6 lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
              Why Families Switch
            </p>
            <h2 className="mt-1 font-heading text-xl font-bold text-frf-forest sm:text-2xl">
              First Rain Farms vs. Regular Packaged Food
            </h2>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-frf-forest/12 text-[11px] uppercase tracking-wider text-frf-forest/55">
                    <th className="pb-2.5 pr-3">Standard</th>
                    <th className="pb-2.5 pr-3 font-bold text-frf-forest">First Rain Farms</th>
                    <th className="pb-2.5">Supermarket Brands</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-frf-forest/10">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.feature}>
                      <td className="py-3 pr-3 font-semibold text-frf-forest">{row.feature}</td>
                      <td className="py-3 pr-3 text-frf-forest">
                        <span className="inline-flex items-start gap-1.5 font-medium">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-frf-sage" />
                          {row.frf}
                        </span>
                      </td>
                      <td className="py-3 text-frf-forest/55">
                        <span className="inline-flex items-start gap-1.5">
                          <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-frf-forest/35" />
                          {row.market}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: 2 High-Converting E-Commerce Merchandising Cards */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            {/* Combos & Gifting Card */}
            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-frf-forest/10 bg-frf-cream/75 p-5 sm:p-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-frf-terracotta">
                    <Gift className="h-3.5 w-3.5" />
                    Value Bundles &amp; Gifting
                  </span>
                  <span className="text-xs font-bold text-frf-sage">Save up to 15%</span>
                </div>
                <h3 className="mt-3 font-heading text-lg font-bold text-frf-forest">
                  Family Pantry Boxes &amp; Festival Gifts
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/75">
                  Thoughtfully paired cow ghee, cold-pressed oil, and village spice gift boxes with
                  personal notes included — ideal for family kitchens or gifting.
                </p>
              </div>
              <Link
                href="/gifting"
                className="mt-4 inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-lg bg-frf-forest px-4 text-xs font-bold text-white transition-colors hover:bg-frf-terracotta"
              >
                Shop Combos &amp; Gift Boxes
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Friday Global Export Card */}
            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs sm:p-6">
              <div className="flex items-start gap-4">
                <div className="relative hidden h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-frf-forest/10 sm:block">
                  <Image
                    src="https://cdn.firstrainfarms.com/banners/about-us-banner.webp"
                    alt="First Rain Farms village farmland"
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-frf-terracotta">
                    <Globe className="h-3.5 w-3.5" />
                    Weekly Export · Batch INTL-2026-W52
                  </span>
                  <h3 className="mt-1 font-heading text-lg font-bold text-frf-forest">
                    Shipped Abroad Every Friday
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
                    Order by <strong>Wed 11:59 PM IST</strong> for consolidated Friday air shipping
                    to USA, UK, Canada, UAE &amp; Singapore.
                  </p>
                </div>
              </div>
              <Link
                href="/global-shipping"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-frf-terracotta hover:text-frf-forest"
              >
                Check Export Rates &amp; Cutoff Schedule
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3. COMPACT BUYER FAQ ACCORDION */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                Helpful Info
              </p>
              <h2 className="mt-1 font-heading text-xl font-bold text-frf-forest sm:text-2xl">
                Common Questions Before Ordering
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-frf-forest/70">
                Everything you need to know about batch freshness, glass-jar protection, and Friday
                international shipping.
              </p>
            </div>

            <div className="divide-y divide-frf-forest/10 lg:col-span-8">
              {BUYER_FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-3.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left text-sm font-bold text-frf-forest hover:text-frf-terracotta"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-frf-terracotta transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2 pr-6 text-xs leading-relaxed text-frf-forest/75">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
