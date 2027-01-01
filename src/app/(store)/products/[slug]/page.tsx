import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, MapPin, ShieldCheck, Star } from 'lucide-react';
import { PdpImageGallery } from '@/components/store/pdp-image-gallery';
import { PdpInteractive } from '@/components/store/pdp-interactive';
import { ProductReviewsSection } from '@/components/store/product-reviews-section';
import { ProductSoilTimeline } from '@/components/store/product-soil-timeline';
import { getDefaultStorefrontVariant } from '@/lib/catalog/availability';
import { getProductBySlug } from '@/lib/catalog/queries';
import { evaluateSeasonalWindow } from '@/lib/catalog/seasonal';
import { computeRatingSummary } from '@/lib/reviews/eligibility';
import { getProductReviewsPageData } from '@/lib/reviews/queries';
import type { ProductReviewsResponse } from '@/lib/reviews/types';
import { serializeJsonLd } from '@/lib/security/safe-json';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: 'Product Not Found' };

  const ogImageUrl = `/api/og/harvest-share?p=${encodeURIComponent(product.slug)}`;
  const description = `${product.subtitle} — Sourced from ${product.villageOrigin}, ${product.stateOrigin}.`;

  return {
    title: product.title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: `${product.title} | First Rain Farms`,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: 'image/jpeg',
          alt: `${product.title} — ${product.villageOrigin}, ${product.stateOrigin}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${product.title} | First Rain Farms`,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const emptyReviewsData: ProductReviewsResponse = {
    summary: computeRatingSummary([]),
    reviews: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    viewer: {
      isAuthenticated: false,
      canReview: false,
      eligibilityCode: 'SIGN_IN_REQUIRED',
      pendingDeliveryCount: 0,
      eligibleItems: [],
      myReviews: [],
    },
  };

  // Fetch public published reviews & WhatsApp support number server-side (keeps PDP ISR-cacheable)
  const [initialReviewsData, paymentSupport] = await Promise.all([
    getProductReviewsPageData({
      productId: product.id,
      productVendorId: product.vendorId ?? '',
      currentUser: null,
    }).catch(() => emptyReviewsData),
    getPaymentSupportSettings(),
  ]);

  const defaultVariant = getDefaultStorefrontVariant(product.variants);
  const seasonal = evaluateSeasonalWindow(product);
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com').replace(/\/$/, '');

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.descriptionMd,
    image: product.imageUrls.map((u) => (u.startsWith('http') ? u : `${baseUrl}${u}`)),
    brand: { '@type': 'Brand', name: 'First Rain Farms' },
    sku: defaultVariant?.sku,
    offers: product.variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      priceCurrency: 'INR',
      price: (v.salePricePaise / 100).toFixed(2),
      availability:
        seasonal.status === 'UPCOMING'
          ? 'https://schema.org/PreOrder'
          : seasonal.status === 'ENDED'
            ? 'https://schema.org/OutOfStock'
            : (v.isMadeToOrder
                ? (v.madeToOrderAvailable ?? 0) > 0
                : v.batches.reduce((s, b) => s + b.available, 0) > 0)
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
      url: `${baseUrl}/products/${product.slug}?variant_sku=${encodeURIComponent(v.sku)}`,
    })),
  };

  if (initialReviewsData.summary.totalReviews > 0) {
    jsonLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: initialReviewsData.summary.averageRating.toFixed(1),
      reviewCount: initialReviewsData.summary.totalReviews,
      bestRating: '5',
      worstRating: '1',
    };
    jsonLd.review = initialReviewsData.reviews.slice(0, 5).map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.reviewerDisplayName },
      datePublished: r.createdAt.slice(0, 10),
      name: r.title ?? undefined,
      reviewBody: r.body ?? undefined,
      reviewRating: {
        '@type': 'Rating',
        ratingValue: r.rating,
        bestRating: 5,
        worstRating: 1,
      },
    }));
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-frf-forest/65 sm:mb-6">
        <Link href="/" className="hover:text-frf-terracotta">
          Home
        </Link>
        {product.parentCategorySlug && product.parentCategoryName && (
          <>
            <span>/</span>
            <Link
              href={`/collections/${product.parentCategorySlug}`}
              className="hover:text-frf-terracotta"
            >
              {product.parentCategoryName}
            </Link>
          </>
        )}
        {product.categoryName.trim().toLowerCase() !== product.title.trim().toLowerCase() && (
          <>
            <span>/</span>
            <Link href={`/collections/${product.categorySlug}`} className="hover:text-frf-terracotta">
              {product.categoryName}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="font-medium text-frf-forest">{product.title}</span>
      </nav>

      <div className="grid gap-7 lg:grid-cols-12 lg:gap-10">
        {/* Left: Studio Multi-Image Gallery (Vertical Left Thumbnails on Desktop) */}
        <div className="lg:col-span-6">
          <div className="lg:sticky lg:top-24">
            <PdpImageGallery product={product} />
          </div>
        </div>

        {/* Right: Title, Interactive Picker & Details */}
        <div className="space-y-6 lg:col-span-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-frf-terracotta">
                {product.categoryName}
              </p>
              {seasonal.isSeasonal && seasonal.badgeLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-frf-cream px-2.5 py-0.5 text-[11px] font-bold text-frf-forest">
                  <Calendar className="h-3 w-3 text-frf-terracotta" />
                  {seasonal.badgeLabel}
                </span>
              )}
            </div>
            <h1 className="mt-1 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl">
              {product.title}
            </h1>
            <p className="mt-2 font-accent text-base text-frf-forest/75">{product.subtitle}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {initialReviewsData.summary.totalReviews > 0 ? (
                <a
                  href="#customer-reviews"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-frf-ochre/35 bg-frf-cream/85 px-3 py-1 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta"
                >
                  <Star className="h-3.5 w-3.5 fill-frf-ochre text-frf-ochre" />
                  <span className="font-bold tabular-nums">
                    {initialReviewsData.summary.averageRating.toFixed(1)}
                  </span>
                  <span className="text-frf-forest/60">·</span>
                  <span>
                    {initialReviewsData.summary.totalReviews} verified{' '}
                    {initialReviewsData.summary.totalReviews === 1 ? 'review' : 'reviews'}
                  </span>
                </a>
              ) : (
                <a
                  href="#customer-reviews"
                  className="inline-flex items-center gap-1 text-xs font-medium text-frf-forest/65 hover:text-frf-terracotta"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
                  Verified-buyer reviews open upon delivery
                </a>
              )}
            </div>
          </div>

          <PdpInteractive product={product} whatsappNumber={paymentSupport.whatsapp_number} />

          {/* Unified Harvest, Origin & Product Details Card */}
          <div className="divide-y divide-frf-forest/10 rounded-2xl border border-frf-forest/15 bg-white/65 px-5">
            <div className="py-4">
              <h3 className="font-heading text-sm font-bold text-frf-forest">About This Harvest</h3>
              <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-frf-terracotta">
                <MapPin className="h-3.5 w-3.5" />
                Origin · {product.villageOrigin}, {product.stateOrigin}
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/80">
                {product.descriptionMd}
              </p>
              <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-frf-forest/65">
                <ShieldCheck className="h-4 w-4 shrink-0 text-frf-sage" />
                {product.fssaiLicenseNo ? (
                  <>
                    FSSAI License: <code>{product.fssaiLicenseNo}</code> · Packed &amp; Sold by
                    First Rain Farms
                  </>
                ) : (
                  <>Packed &amp; Quality-Checked by First Rain Farms</>
                )}
              </p>
            </div>
            <div className="py-4">
              <h3 className="font-heading text-sm font-bold text-frf-forest">Ingredients</h3>
              <p className="mt-1.5 text-sm text-frf-forest/80">{product.ingredients}</p>
            </div>
            <div className="py-4">
              <h3 className="font-heading text-sm font-bold text-frf-forest">
                Storage &amp; Shelf Life
              </h3>
              <p className="mt-1.5 text-sm text-frf-forest/80">
                {product.storageInstructions} Typical shelf life: {product.shelfLifeDays} days from
                packing.
              </p>
            </div>
          </div>
        </div>
      </div>

      <ProductSoilTimeline product={product} />

      <ProductReviewsSection
        productId={product.id}
        productSlug={product.slug}
        productTitle={product.title}
        initialData={initialReviewsData}
      />
    </div>
  );
}
