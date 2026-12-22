import { asc, eq } from 'drizzle-orm';
import { ArrowRight, QrCode } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {
  type PublicVillagePartner,
  VillageStoryInteractive,
} from '@/components/store/village-story-interactive';
import { getDb, schema } from '@/lib/db';

export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Our Village Story — Direct From Indian Farmers',
  description:
    'Discover how First Rain Farms connects village farmers, traditional food knowledge, authentic ingredients, and thoughtfully sourced products directly to your kitchen.',
};

async function getApprovedVillagePartners(): Promise<PublicVillagePartner[]> {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: schema.vendors.id,
        slug: schema.vendors.slug,
        businessName: schema.vendors.businessName,
        village: schema.vendors.village,
        district: schema.vendors.district,
        state: schema.vendors.state,
        originStory: schema.vendors.originStoryMd,
        heroImageUrl: schema.vendors.heroImageUrl,
      })
      .from(schema.vendors)
      .where(eq(schema.vendors.status, 'APPROVED'))
      .orderBy(asc(schema.vendors.businessName));

    return rows;
  } catch {
    return [];
  }
}

export default async function OurVillagesPage() {
  const partners = await getApprovedVillagePartners();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      {/* Panoramic Village Story Hero */}
      <div className="overflow-hidden rounded-3xl border border-frf-forest/15 bg-frf-forest text-frf-cream shadow-lg">
        <div className="relative aspect-[16/10] max-h-[440px] w-full sm:aspect-[16/9]">
          <Image
            src="/brand/banners/about-us-banner.webp"
            alt="Sunlit Indian village farmland where First Rain Farms partners grow and craft traditional foods"
            fill
            priority
            quality={92}
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-frf-forest-deep/92 via-frf-forest-deep/45 to-transparent" />
          <div className="absolute inset-x-5 bottom-5 max-w-2xl sm:inset-x-10 sm:bottom-9">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-ochre">
              Our Village Story · Life Grows Here, Naturally.
            </p>
            <h1 className="mt-2 font-heading text-2xl font-bold leading-tight sm:text-4xl lg:text-[44px]">
              Real Food Starts in a Village, Not a Factory.
            </h1>
            <p className="mt-2.5 text-xs leading-relaxed text-frf-cream/90 sm:text-sm">
              We bring together village farmers, traditional food knowledge, and authentic
              ingredients — thoughtfully sourced in small batches so your family always knows who
              grew your food.
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Story Workspace */}
      <div className="mt-12">
        <VillageStoryInteractive partners={partners} />
      </div>

      {/* Bottom Action Bar */}
      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-frf-forest/12 bg-frf-cream/70 p-6 sm:p-8">
        <div>
          <p className="font-heading text-xl font-bold text-frf-forest">
            Ready to bring village-crafted food home?
          </p>
          <p className="mt-1 text-sm text-frf-forest/75">
            Explore small-batch harvests or verify a pack already in your kitchen.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/shop"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-frf-forest px-6 text-sm font-semibold text-white transition-colors hover:bg-frf-terracotta"
          >
            Shop Village Harvests
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/track"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-frf-forest/25 bg-white px-5 text-sm font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
          >
            <QrCode className="h-4 w-4 text-frf-terracotta" />
            Trace a Pack
          </Link>
        </div>
      </div>
    </div>
  );
}
