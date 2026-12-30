import { describe, expect, it } from 'vitest';
import {
  buildFacebookShareUrl,
  buildInstagramCaption,
  buildOrderShareContext,
  buildShareCardCopy,
  buildTrackedShareUrl,
  buildWhatsAppShareUrl,
  buildXShareUrl,
  canShowOrderSharePrompt,
  SHARE_CARD_HEADING,
} from './harvest-share';

describe('Post-Order Village Harvest Sharing', () => {
  it('only enables sharing on PAID orders or PENDING orders after UTR submission', () => {
    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'PAID',
        fulfillmentStatus: 'UNFULFILLED',
      }),
    ).toBe(true);

    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'UNFULFILLED',
        manualUtrSubmitted: '412345678901',
      }),
    ).toBe(true);

    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'UNFULFILLED',
        manualPaymentMarkedPaid: true,
      }),
    ).toBe(true);

    // Must NOT distract before payment is submitted
    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'UNFULFILLED',
        manualUtrSubmitted: null,
        manualPaymentMarkedPaid: false,
      }),
    ).toBe(false);

    // Must NEVER show on cancelled, expired, failed, or refunded orders
    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'PAID',
        fulfillmentStatus: 'CANCELLED',
      }),
    ).toBe(false);
    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'EXPIRED',
        fulfillmentStatus: 'CANCELLED',
        manualUtrSubmitted: '412345678901',
      }),
    ).toBe(false);
    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'FAILED',
        fulfillmentStatus: 'CANCELLED',
      }),
    ).toBe(false);
    expect(
      canShowOrderSharePrompt({
        paymentStatus: 'REFUNDED',
        fulfillmentStatus: 'DELIVERED',
      }),
    ).toBe(false);
  });

  it('routes single-product orders to /products/<slug> and builds clean UTM + OG paths', () => {
    const ctx = buildOrderShareContext([
      {
        productId: 'p1',
        slug: 'drumsticks',
        title: 'Drumsticks',
        village: 'Ambaripet',
        imageUrl: 'https://cdn.firstrainfarms.com/products/drumsticks-hero.webp',
        lineTotalPaise: 3000,
      },
      // Duplicate batch of same product should aggregate, not count as 2 products
      {
        productId: 'p1',
        slug: 'drumsticks',
        title: 'Drumsticks',
        village: 'Ambaripet',
        imageUrl: null,
        lineTotalPaise: 5000,
      },
    ]);

    expect(ctx).not.toBeNull();
    expect(ctx!.totalUniqueProducts).toBe(1);
    expect(ctx!.primarySlug).toBe('drumsticks');
    expect(ctx!.otherSlugs).toEqual([]);
    expect(ctx!.sharePath).toBe('/products/drumsticks');
    expect(ctx!.ogImagePath).toBe('/api/og/harvest-share?p=drumsticks');
    expect(ctx!.storyImagePath).toBe('/api/og/harvest-share?p=drumsticks&format=story');

    const waUrl = buildWhatsAppShareUrl(ctx!, 'https://firstrainfarms.com');
    expect(waUrl).toContain('https://wa.me/?text=');
    expect(decodeURIComponent(waUrl)).toContain(
      'https://firstrainfarms.com/products/drumsticks?utm_source=order_share&utm_medium=whatsapp&utm_campaign=village_harvest',
    );
    expect(decodeURIComponent(waUrl)).toContain('Ambaripet');
  });

  it('ranks highest-amount product first + 2 other products for multi-product OG cards', () => {
    const ctx = buildOrderShareContext([
      {
        productId: 'p-drum',
        slug: 'drumsticks',
        title: 'Drumsticks',
        village: 'Ambaripet',
        imageUrl: 'https://cdn.firstrainfarms.com/products/drumsticks-hero.webp',
        lineTotalPaise: 3000,
      },
      {
        productId: 'p-ghee',
        slug: 'bilona-cow-ghee',
        title: 'Bilona Cow Ghee',
        village: 'Mangalagiri',
        imageUrl: 'https://cdn.firstrainfarms.com/products/ghee.webp',
        lineTotalPaise: 149900,
      },
      {
        productId: 'p-oil',
        slug: 'cold-pressed-groundnut-oil',
        title: 'Cold-Pressed Groundnut Oil',
        village: 'Nalgonda',
        imageUrl: 'https://cdn.firstrainfarms.com/products/oil.webp',
        lineTotalPaise: 54900,
      },
      {
        productId: 'p-turmeric',
        slug: 'turmeric-powder',
        title: 'Turmeric Powder',
        village: 'Duggirala',
        imageUrl: 'https://cdn.firstrainfarms.com/products/turmeric.webp',
        lineTotalPaise: 24900,
      },
    ]);

    expect(ctx).not.toBeNull();
    expect(ctx!.totalUniqueProducts).toBe(4);
    expect(ctx!.primarySlug).toBe('bilona-cow-ghee');
    expect(ctx!.primaryVillage).toBe('Mangalagiri');
    expect(ctx!.otherSlugs).toEqual(['cold-pressed-groundnut-oil', 'turmeric-powder']);
    expect(ctx!.sharePath).toBe(
      '/harvest-share?p=bilona-cow-ghee&more=cold-pressed-groundnut-oil%2Cturmeric-powder&total=4',
    );
    expect(ctx!.ogImagePath).toBe(
      '/api/og/harvest-share?p=bilona-cow-ghee&more=cold-pressed-groundnut-oil%2Cturmeric-powder&total=4',
    );

    // UTM tags preserve existing ?p=...&more=... params cleanly across all channels
    const fb = buildFacebookShareUrl(ctx!, 'https://firstrainfarms.com');
    expect(decodeURIComponent(fb)).toContain('utm_source=order_share');
    expect(decodeURIComponent(fb)).toContain('utm_medium=facebook');
    expect(decodeURIComponent(fb)).toContain('p=bilona-cow-ghee');

    const xUrl = buildXShareUrl(ctx!, 'https://firstrainfarms.com');
    expect(decodeURIComponent(xUrl)).toContain('utm_medium=x');

    const igCaption = buildInstagramCaption(ctx!, 'https://firstrainfarms.com');
    expect(igCaption).toContain('utm_medium=instagram');
    expect(igCaption).toContain('Mangalagiri');

    const copyUrl = buildTrackedShareUrl(ctx!.sharePath, 'copy_link', 'https://firstrainfarms.com');
    expect(copyUrl).toContain('utm_medium=copy_link');
    expect(copyUrl).toContain('utm_campaign=village_harvest');
  });

  it('uses the exact requested heading and village copy', () => {
    expect(SHARE_CARD_HEADING).toBe('Help Village Farmers Reach More Family');
    expect(buildShareCardCopy('Ambaripet')).toBe(
      "If you'd like, pass the word to family or neighbours — every direct order supports farming families in Ambaripet and across our partner villages.",
    );
    expect(buildShareCardCopy(null)).toContain('Indian village farming families');
  });
});
