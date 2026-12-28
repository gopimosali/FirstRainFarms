import { describe, expect, it } from 'vitest';
import {
  buildPublicObjectKeyFromQuarantine,
  buildQuarantineObjectKey,
  sanitizeR2KeySegment,
} from './r2';

describe('Cloudflare R2 descriptive object key naming', () => {
  it('sanitizes product slugs, actions, and filenames safely', () => {
    expect(sanitizeR2KeySegment('Banganapalle Mangoes (Fresh!)')).toBe('banganapalle-mangoes-fresh');
    expect(sanitizeR2KeySegment('../../etc/passwd')).toBe('etc-passwd');
    expect(sanitizeR2KeySegment('   ')).toBe('');
  });

  it('builds descriptive per-product gallery and timeline keys for product_photo uploads', () => {
    const heroQ = buildQuarantineObjectKey({
      purpose: 'product_photo',
      extension: 'webp',
      productSlug: 'turmeric-powder',
      assetAction: 'hero-1',
      randomSuffix: 'a1b2c3d4',
    });
    expect(heroQ).toBe(
      'quarantine/product_photo/turmeric-powder/turmeric-powder-hero-1-a1b2c3d4.webp',
    );
    expect(
      buildPublicObjectKeyFromQuarantine({
        quarantineKey: heroQ,
        purpose: 'product_photo',
        extension: 'webp',
      }),
    ).toBe('products/turmeric-powder/turmeric-powder-hero-1-a1b2c3d4.webp');

    const timelineQ = buildQuarantineObjectKey({
      purpose: 'product_photo',
      extension: 'webp',
      productSlug: 'turmeric-powder',
      assetAction: 'timeline-2',
      randomSuffix: 'deadbeef',
    });
    expect(timelineQ).toBe(
      'quarantine/product_photo/turmeric-powder/turmeric-powder-timeline-2-deadbeef.webp',
    );
    expect(
      buildPublicObjectKeyFromQuarantine({
        quarantineKey: timelineQ,
        purpose: 'product_photo',
        extension: 'webp',
      }),
    ).toBe('products/turmeric-powder/turmeric-powder-timeline-2-deadbeef.webp');
  });

  it('preserves sanitized filename stem when uploading from Media Library without a product slug', () => {
    const qKey = buildQuarantineObjectKey({
      purpose: 'product_photo',
      extension: 'webp',
      originalFilename: '08-Avakaya Mango Pickle.webp',
      randomSuffix: '1234abcd',
    });
    expect(qKey).toBe('quarantine/product_photo/08-avakaya-mango-pickle-1234abcd.webp');
    expect(
      buildPublicObjectKeyFromQuarantine({
        quarantineKey: qKey,
        purpose: 'product_photo',
        extension: 'webp',
      }),
    ).toBe('products/08-avakaya-mango-pickle-1234abcd.webp');
  });

  it('always enforces verified extension and rejects unsafe traversal paths when promoting', () => {
    expect(
      buildPublicObjectKeyFromQuarantine({
        quarantineKey: 'quarantine/product_photo/turmeric-powder/turmeric-powder-hero-1-a1b2c3d4.jpg',
        purpose: 'product_photo',
        extension: 'webp',
      }),
    ).toBe('products/turmeric-powder/turmeric-powder-hero-1-a1b2c3d4.webp');

    const unsafe = buildPublicObjectKeyFromQuarantine({
      quarantineKey: 'quarantine/product_photo/../../secret/file.webp',
      purpose: 'product_photo',
      extension: 'webp',
    });
    expect(unsafe).toMatch(/^products\/[0-9a-f-]{36}\.webp$/);
  });

  it('keeps random UUID keys for private customer & KYC uploads to prevent PII leakage', () => {
    const reviewQ = buildQuarantineObjectKey({
      purpose: 'review_photo',
      extension: 'webp',
      productSlug: 'turmeric-powder',
      originalFilename: 'ravi-kumar-home-photo.webp',
      randomSuffix: '11223344',
    });
    expect(reviewQ).toMatch(/^quarantine\/review_photo\/[0-9a-f-]{36}\.webp$/);

    const reviewPub = buildPublicObjectKeyFromQuarantine({
      quarantineKey: reviewQ,
      purpose: 'review_photo',
      extension: 'webp',
    });
    expect(reviewPub).toMatch(/^reviews\/[0-9a-f-]{36}\.webp$/);

    const kycQ = buildQuarantineObjectKey({
      purpose: 'vendor_kyc',
      extension: 'pdf',
      originalFilename: 'pan-card-12345.pdf',
    });
    expect(kycQ).toMatch(/^quarantine\/vendor_kyc\/[0-9a-f-]{36}\.pdf$/);
  });
});
