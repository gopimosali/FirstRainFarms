import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, CheckCircle2, FileText, MapPin, QrCode, ShieldCheck } from 'lucide-react';
import { getBatchTraceabilityByCode } from '@/lib/catalog/queries';

export const revalidate = 3600; // ISR: instant mobile QR scans

interface BatchPageProps {
  params: Promise<{ batchCode: string }>;
}

export async function generateMetadata({ params }: BatchPageProps): Promise<Metadata> {
  const { batchCode } = await params;
  const record = await getBatchTraceabilityByCode(batchCode);
  if (!record) return { title: 'Batch Not Found' };

  return {
    title: `Batch ${record.batch.batchCode} — ${record.product.title}`,
    description: `Verified origin certificate for ${record.product.title} (${record.variant.label}) harvested in ${record.product.villageOrigin}, ${record.product.stateOrigin}.`,
    // F19: Keep high-churn QR traceability pages out of search index
    robots: { index: false, follow: true },
  };
}

export default async function BatchTraceabilityPage({ params }: BatchPageProps) {
  const { batchCode } = await params;
  const record = await getBatchTraceabilityByCode(batchCode);
  if (!record) notFound();

  const { product, variant, batch } = record;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-frf-forest/15 bg-white/80 shadow-sm">
        {/* Header Seal */}
        <div className="bg-frf-forest px-6 py-7 text-frf-cream">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-frf-ochre">
                <QrCode className="h-4 w-4" />
                Verified Harvest Traceability
              </p>
              <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">
                {product.title}
              </h1>
              <p className="mt-1 text-sm text-frf-cream/80">{variant.label}</p>
            </div>
            <Image
              src="/brand/logos/logo-circular-icon.webp"
              alt="First Rain Farms Seal"
              width={64}
              height={64}
              className="h-14 w-14 shrink-0"
            />
          </div>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-frf-cream/15 px-3.5 py-1 text-xs font-mono font-bold text-frf-cream">
            <CheckCircle2 className="h-3.5 w-3.5 text-frf-ochre" />
            Batch Code: {batch.batchCode} · Status: {batch.status}
          </div>
        </div>

        {/* Traceability Metadata Grid */}
        <div className="space-y-6 p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-frf-forest/10 bg-frf-cream/60 p-4">
              <p className="inline-flex items-center gap-1 text-xs text-frf-forest/65">
                <Calendar className="h-3.5 w-3.5 text-frf-terracotta" /> Harvest Date
              </p>
              <p className="mt-1 font-heading text-base font-bold text-frf-forest">
                {batch.harvestDate}
              </p>
            </div>
            <div className="rounded-xl border border-frf-forest/10 bg-frf-cream/60 p-4">
              <p className="inline-flex items-center gap-1 text-xs text-frf-forest/65">
                <Calendar className="h-3.5 w-3.5 text-frf-terracotta" /> Packed Date
              </p>
              <p className="mt-1 font-heading text-base font-bold text-frf-forest">
                {batch.packedDate ?? batch.harvestDate}
              </p>
            </div>
            <div className="rounded-xl border border-frf-forest/10 bg-frf-cream/60 p-4">
              <p className="inline-flex items-center gap-1 text-xs text-frf-forest/65">
                <Calendar className="h-3.5 w-3.5 text-frf-terracotta" /> Best Before
              </p>
              <p className="mt-1 font-heading text-base font-bold text-frf-forest">
                {batch.expiryDate}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-frf-forest/15 bg-frf-cream-dark/40 p-5">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta">
              <MapPin className="h-4 w-4" />
              Village Origin: {product.villageOrigin}, {product.stateOrigin}
            </p>
            <h2 className="mt-1 font-heading text-lg font-bold text-frf-forest">
              {product.vendorName}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-frf-forest/80">
              {product.vendorVillageStory}
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-frf-forest/70">
              <ShieldCheck className="h-4 w-4 text-frf-sage" />
              {product.fssaiLicenseNo ? (
                <>
                  FSSAI License: <code>{product.fssaiLicenseNo}</code> ·{' '}
                </>
              ) : null}
              HSN: <code>{variant.hsnCode}</code>
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-frf-forest/10 pt-5">
            {batch.labReportUrl ? (
              <a
                href={batch.labReportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-frf-terracotta underline"
              >
                <FileText className="h-4 w-4" />
                Download Lab Purity Report (PDF)
              </a>
            ) : (
              <p className="text-xs text-frf-forest/65">
                Small-batch purity verified at First Rain Farms intake QC.
              </p>
            )}

            <Link
              href={`/products/${product.slug}?variant_sku=${encodeURIComponent(variant.sku)}`}
              className="rounded-full bg-frf-forest px-6 py-2.5 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Reorder This Staple
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
