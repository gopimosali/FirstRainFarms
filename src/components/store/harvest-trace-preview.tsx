'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Calendar, CheckCircle2, MapPin, QrCode, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

const FEATURED_BATCHES = [
  {
    batchCode: 'FRF-GHE-2612A',
    product: 'A2 Bilona Cultured Cow Ghee',
    variant: '250ml Trial Glass Jar',
    village: 'Tenali, Guntur',
    state: 'Andhra Pradesh',
    harvestDate: '2026-12-05',
    packedDate: '2026-12-08',
    expiryDate: '2027-08-31',
    producer: 'Srinivasa Village Dairy Collective (14 Families)',
    fssai: '10126000001001',
    note: 'Hand-churned at dawn from whole curd of free-grazing indigenous Ongole & Gir cows.',
  },
  {
    batchCode: 'FRF-TUR-2612A',
    product: 'Salem Heirloom Turmeric Powder',
    variant: '100g Trial Pouch',
    village: 'Duggirala, Guntur',
    state: 'Andhra Pradesh',
    harvestDate: '2026-11-18',
    packedDate: '2026-12-01',
    expiryDate: '2027-11-30',
    producer: 'Duggirala Women Farmer Group',
    fssai: '10126000001001',
    note: '5.2%+ natural curcumin. Boiled gently, sun-dried on woven mats, and cold-milled.',
  },
  {
    batchCode: 'FRF-OIL-2612A',
    product: 'Wood-Pressed Groundnut Oil',
    variant: '1L Export Food-Grade Tin',
    village: 'Anantapur',
    state: 'Andhra Pradesh',
    harvestDate: '2026-12-02',
    packedDate: '2026-12-06',
    expiryDate: '2027-06-05',
    producer: 'Rayalaseema Ghani Producers',
    fssai: '10126000001001',
    note: 'Cold-pressed below 42°C on traditional Vagai wooden chekku mills. Zero refining.',
  },
];

export function HarvestTracePreview() {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = FEATURED_BATCHES[selectedIdx] ?? FEATURED_BATCHES[0]!;

  return (
    <div className="frf-paper-card relative overflow-hidden rounded-3xl p-5 sm:p-8">
      {/* Subtle top stitched terracotta rule */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-frf-forest/20 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-frf-forest text-frf-ochre">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-frf-terracotta">
              Live Harvest Ledger
            </p>
            <h3 className="font-heading text-lg font-bold text-frf-forest">
              Batch Traceability Certificate
            </h3>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-frf-forest/10 px-3 py-1 font-mono text-xs font-bold text-frf-forest">
          <CheckCircle2 className="h-3.5 w-3.5 text-frf-sage" />
          {current.batchCode}
        </span>
      </div>

      {/* Interactive Batch Switcher Pills */}
      <div className="no-scrollbar -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {FEATURED_BATCHES.map((b, idx) => {
          const active = idx === selectedIdx;
          return (
            <button
              key={b.batchCode}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`min-h-10 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-frf-forest bg-frf-forest text-frf-cream'
                  : 'border-frf-forest/20 bg-white/70 text-frf-forest hover:border-frf-terracotta'
              }`}
            >
              {b.batchCode}
            </button>
          );
        })}
      </div>

      {/* Certificate Body */}
      <div className="mt-5 grid gap-5 sm:grid-cols-12">
        <div className="space-y-3 sm:col-span-8">
          <div>
            <p className="font-heading text-xl font-bold text-frf-forest">{current.product}</p>
            <p className="text-xs text-frf-forest/70">{current.variant}</p>
          </div>
          <p className="font-accent text-sm italic leading-relaxed text-frf-forest/85">
            &ldquo;{current.note}&rdquo;
          </p>

          <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-3">
            <div className="rounded-xl border border-frf-forest/12 bg-white/60 p-3">
              <p className="inline-flex items-center gap-1 text-[11px] text-frf-forest/60">
                <Calendar className="h-3 w-3 text-frf-terracotta" /> Harvested
              </p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-frf-forest">
                {current.harvestDate}
              </p>
            </div>
            <div className="rounded-xl border border-frf-forest/12 bg-white/60 p-3">
              <p className="inline-flex items-center gap-1 text-[11px] text-frf-forest/60">
                <Calendar className="h-3 w-3 text-frf-terracotta" /> Best Before
              </p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-frf-forest">
                {current.expiryDate}
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-frf-forest/12 bg-white/60 p-3 sm:col-span-1">
              <p className="inline-flex items-center gap-1 text-[11px] text-frf-forest/60">
                <MapPin className="h-3 w-3 text-frf-terracotta" /> Origin
              </p>
              <p className="mt-0.5 text-xs font-bold text-frf-forest">{current.village}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between rounded-2xl border border-frf-forest/12 bg-frf-cream-dark/55 p-4 text-center sm:col-span-4">
          <Image
            src="/brand/logos/logo-circular-icon.webp"
            alt="First Rain Farms Purity Seal"
            width={76}
            height={76}
            className="h-16 w-16"
          />
          <div className="mt-3">
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-frf-forest">
              <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
              FSSAI Verified
            </p>
            <p className="font-mono text-[11px] text-frf-forest/65">{current.fssai}</p>
          </div>
          <Link
            href={`/batch/${current.batchCode}`}
            className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-full bg-frf-terracotta px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-forest"
          >
            Open Full Certificate →
          </Link>
        </div>
      </div>
    </div>
  );
}
