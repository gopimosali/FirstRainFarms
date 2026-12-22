'use client';

import { ArrowRight, QrCode, Sparkles } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

const LABEL_FIELDS = [
  {
    id: 'origin',
    tag: 'Village Origin',
    preview: 'Verified Partner Village',
    detail:
      'Every jar names the village and state where its ingredients were sourced or crafted — never a vague national distributor address.',
  },
  {
    id: 'harvest',
    tag: 'Harvest & Batch Date',
    preview: 'Small-Batch Run Code',
    detail:
      'We print the batch code alongside harvest and packing windows so you can verify freshness before you even break the seal.',
  },
  {
    id: 'method',
    tag: 'Preparation Method',
    preview: 'Plain-English Craft Note',
    detail:
      'Clear descriptions of how the food was prepared (such as curd-churned, wood-pressed, or sun-dried) without unverified claims.',
  },
  {
    id: 'qr',
    tag: 'Scannable Batch QR',
    preview: 'Instant Origin Lookup',
    detail:
      'Point your phone camera at the QR code to open the live batch certificate with producer origin, FSSAI registration, and shelf-life dates.',
  },
] as const;

export function PackTraceExplainer() {
  const [selectedId, setSelectedId] = useState<(typeof LABEL_FIELDS)[number]['id']>('origin');
  const active = LABEL_FIELDS.find((f) => f.id === selectedId) ?? LABEL_FIELDS[0];

  return (
    <div className="rounded-3xl border border-frf-forest/12 bg-frf-cream/65 p-6 sm:p-8">
      <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-frf-forest/15 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 pb-3">
              <div className="flex items-center gap-2.5">
                <Image
                  src="/brand/logos/logo-circular-icon.webp"
                  alt="First Rain Farms emblem"
                  width={34}
                  height={34}
                  className="h-8 w-8"
                />
                <div>
                  <p className="font-heading text-xs font-bold text-frf-forest">First Rain Farms</p>
                  <p className="font-accent text-[11px] italic text-frf-terracotta">
                    What Every Pack Tells You
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-frf-cream px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-frf-forest">
                Batch Proof
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {LABEL_FIELDS.map((field) => {
                const isSelected = field.id === active.id;
                return (
                  <button
                    key={field.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(field.id)}
                    className={`flex min-h-14 flex-col justify-between rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-frf-forest bg-frf-forest text-white shadow-xs'
                        : 'border-dashed border-frf-forest/25 bg-frf-ivory text-frf-forest hover:border-frf-terracotta'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        isSelected ? 'text-frf-ochre' : 'text-frf-terracotta'
                      }`}
                    >
                      {field.tag}
                    </span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold">
                      {field.id === 'qr' && <QrCode className="h-3.5 w-3.5 shrink-0" />}
                      {field.preview}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-frf-terracotta">
            <Sparkles className="h-3.5 w-3.5 text-frf-ochre" />
            Inside Every Label · {active.tag}
          </p>
          <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/85 sm:text-[15px]">
            {active.detail}
          </p>
          <div className="mt-5">
            <Link
              href="/track"
              className="inline-flex min-h-10 items-center gap-2 text-xs font-bold text-frf-forest transition hover:text-frf-terracotta"
            >
              <QrCode className="h-4 w-4 text-frf-terracotta" />
              Try checking a batch code or order
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
