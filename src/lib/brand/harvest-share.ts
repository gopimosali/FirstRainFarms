export type ShareChannel =
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'native_share'
  | 'copy_link';

export interface ShareableOrderLineInput {
  productId: string;
  slug: string;
  title: string;
  village: string | null;
  imageUrl: string | null;
  lineTotalPaise: number;
}

export interface OrderShareContext {
  primarySlug: string;
  primaryTitle: string;
  primaryVillage: string | null;
  primaryImageUrl: string | null;
  otherSlugs: string[];
  otherTitles: string[];
  otherImageUrls: Array<string | null>;
  totalUniqueProducts: number;
  sharePath: string;
  ogImagePath: string;
  storyImagePath: string;
}

export const SHARE_CARD_HEADING = 'Help Village Farmers Reach More Family';
export const DEFAULT_APP_ORIGIN = 'https://firstrainfarms.com';
export const SHARE_UTM_SOURCE = 'order_share';
export const SHARE_UTM_CAMPAIGN = 'village_harvest';

const SAFE_SLUG_REGEX = /^[a-z0-9-]{1,120}$/;

export function sanitizeProductSlug(slug: string | null | undefined): string | null {
  if (!slug) return null;
  const cleaned = slug.trim().toLowerCase();
  return SAFE_SLUG_REGEX.test(cleaned) ? cleaned : null;
}

/**
 * Only show the polite post-order share prompt after the customer has either:
 * - completed payment (`PAID`), or
 * - clicked "I Have Paid" / submitted a manual UPI payment (`PENDING` + marked paid / UTR),
 * and never on cancelled, expired, failed, or refunded orders.
 */
export function canShowOrderSharePrompt(input: {
  paymentStatus: string;
  fulfillmentStatus: string;
  manualUtrSubmitted?: string | null;
  manualPaymentMarkedPaid?: boolean;
}): boolean {
  if (input.fulfillmentStatus === 'CANCELLED' || input.fulfillmentStatus === 'RTO') return false;
  if (input.paymentStatus === 'PAID') return true;
  if (
    input.paymentStatus === 'PENDING' &&
    (input.manualPaymentMarkedPaid === true ||
      (typeof input.manualUtrSubmitted === 'string' &&
        input.manualUtrSubmitted.trim().length > 0))
  ) {
    return true;
  }
  return false;
}

/**
 * Aggregates order lines into unique products sorted by highest total spend (paise) DESC
 * with deterministic slug tie-breaker, producing a 100% PII-free share context:
 * - 1 unique product -> links directly to `/products/<slug>`
 * - 2+ unique products -> links to `/harvest-share?p=<highest>&more=<2nd>,<3rd>`
 *   with a dynamic 1200×630 OG card highlighting the highest-amount product + 2 companions.
 */
export function buildOrderShareContext(lines: ShareableOrderLineInput[]): OrderShareContext | null {
  const byProduct = new Map<
    string,
    {
      slug: string;
      title: string;
      village: string | null;
      imageUrl: string | null;
      totalPaise: number;
    }
  >();

  for (const line of lines) {
    const slug = sanitizeProductSlug(line.slug);
    if (!slug) continue;
    const key = line.productId || slug;
    const existing = byProduct.get(key);
    const amount = Math.max(0, Math.round(line.lineTotalPaise || 0));
    if (existing) {
      existing.totalPaise += amount;
      if (!existing.imageUrl && line.imageUrl) existing.imageUrl = line.imageUrl;
      if (!existing.village && line.village) existing.village = line.village.trim() || null;
    } else {
      byProduct.set(key, {
        slug,
        title: line.title.trim() || 'Village Harvest',
        village: line.village?.trim() || null,
        imageUrl: line.imageUrl ?? null,
        totalPaise: amount,
      });
    }
  }

  const ranked = Array.from(byProduct.values()).sort(
    (a, b) => b.totalPaise - a.totalPaise || a.slug.localeCompare(b.slug),
  );

  const primary = ranked[0];
  if (!primary) return null;

  const companions = ranked.slice(1, 3);
  const otherSlugs = companions.map((c) => c.slug);
  const otherTitles = companions.map((c) => c.title);
  const otherImageUrls = companions.map((c) => c.imageUrl);
  const totalUniqueProducts = ranked.length;

  const ogParams = new URLSearchParams({ p: primary.slug });
  if (otherSlugs.length > 0) {
    ogParams.set('more', otherSlugs.join(','));
  }
  if (totalUniqueProducts > 3) {
    ogParams.set('total', String(totalUniqueProducts));
  }

  const storyParams = new URLSearchParams(ogParams);
  storyParams.set('format', 'story');

  const sharePath =
    totalUniqueProducts > 1
      ? `/harvest-share?${ogParams.toString()}`
      : `/products/${encodeURIComponent(primary.slug)}`;

  return {
    primarySlug: primary.slug,
    primaryTitle: primary.title,
    primaryVillage: primary.village,
    primaryImageUrl: primary.imageUrl,
    otherSlugs,
    otherTitles,
    otherImageUrls,
    totalUniqueProducts,
    sharePath,
    ogImagePath: `/api/og/harvest-share?${ogParams.toString()}`,
    storyImagePath: `/api/og/harvest-share?${storyParams.toString()}`,
  };
}

export function buildShareCardCopy(primaryVillage: string | null | undefined): string {
  const village = primaryVillage?.trim();
  if (village) {
    return `If you'd like, pass the word to family or neighbours — every direct order supports farming families in ${village} and across our partner villages.`;
  }
  return "If you'd like, pass the word to family or neighbours — every direct order supports Indian village farming families across our partner villages.";
}

export function buildTrackedShareUrl(
  sharePath: string,
  channel: ShareChannel,
  origin: string = DEFAULT_APP_ORIGIN,
): string {
  const base = origin.replace(/\/$/, '');
  const url = new URL(sharePath.startsWith('/') ? `${base}${sharePath}` : sharePath);
  url.searchParams.set('utm_source', SHARE_UTM_SOURCE);
  url.searchParams.set('utm_medium', channel);
  url.searchParams.set('utm_campaign', SHARE_UTM_CAMPAIGN);
  return url.toString();
}

export function buildShareHeadlineText(ctx: OrderShareContext): string {
  const villagePart = ctx.primaryVillage ? ` from village farmers in ${ctx.primaryVillage}` : '';
  if (ctx.totalUniqueProducts <= 1) {
    return `Just ordered ${ctx.primaryTitle}${villagePart} on First Rain Farms. Pure, single-village farm food — take a look:`;
  }
  const extraCount = ctx.totalUniqueProducts - 1;
  const moreList =
    ctx.otherTitles.length > 0 ? ` (plus ${ctx.otherTitles.join(' & ')})` : ` and ${extraCount} more harvest${extraCount === 1 ? '' : 's'}`;
  return `Just ordered ${ctx.primaryTitle}${moreList}${villagePart} on First Rain Farms. Pure, direct-from-village Indian foods — take a look:`;
}

export function buildWhatsAppShareUrl(
  ctx: OrderShareContext,
  origin: string = DEFAULT_APP_ORIGIN,
): string {
  const url = buildTrackedShareUrl(ctx.sharePath, 'whatsapp', origin);
  const text = `${buildShareHeadlineText(ctx)} ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildFacebookShareUrl(
  ctx: OrderShareContext,
  origin: string = DEFAULT_APP_ORIGIN,
): string {
  const url = buildTrackedShareUrl(ctx.sharePath, 'facebook', origin);
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

export function buildXShareUrl(
  ctx: OrderShareContext,
  origin: string = DEFAULT_APP_ORIGIN,
): string {
  const url = buildTrackedShareUrl(ctx.sharePath, 'x', origin);
  const text = buildShareHeadlineText(ctx).replace(/:$/, '');
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

export function buildInstagramCaption(
  ctx: OrderShareContext,
  origin: string = DEFAULT_APP_ORIGIN,
): string {
  const url = buildTrackedShareUrl(ctx.sharePath, 'instagram', origin);
  const villageTag = ctx.primaryVillage ? ` in ${ctx.primaryVillage}` : '';
  return `Just supported village farming families${villageTag} with fresh ${ctx.primaryTitle} from @firstrainfarms.\n\nLife Grows Here, Naturally.\n${url}\n\n#FirstRainFarms #VillageFarmers #FarmToHome #AuthenticIndianFood`;
}
