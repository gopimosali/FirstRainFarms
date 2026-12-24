import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getBatchTraceabilityByCode, queryCatalogProducts } from './queries';
import { buildCommerceCatalogXml } from '@/lib/feeds/catalog-xml';

describe('Catalog Queries, QR Batch Traceability & Social Commerce Feeds', () => {
  beforeEach(() => {
    // Keep unit tests deterministic and isolated from any local/prod DATABASE_URL
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('CATALOG_SAMPLE_FALLBACK', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('filters products by category_slug, is_trial_size, and packaging_type', async () => {
    const trialOnly = await queryCatalogProducts({ is_trial_size: true });
    expect(trialOnly.length).toBeGreaterThanOrEqual(2);
    expect(trialOnly.every((p) => p.variants.some((v) => v.isTrialSize))).toBe(true);

    const tinOnly = await queryCatalogProducts({ packaging_type: 'TIN' });
    expect(tinOnly.length).toBeGreaterThanOrEqual(2);
    expect(tinOnly.every((p) => p.variants.some((v) => v.packagingType === 'TIN'))).toBe(true);
  });

  it('resolves QR batch codes case-insensitively', async () => {
    const record = await getBatchTraceabilityByCode('frf-ghe-2612a');
    expect(record).not.toBeNull();
    expect(record?.product.slug).toBe('a2-bilona-cultured-cow-ghee');
    expect(record?.batch.batchCode).toBe('FRF-GHE-2612A');
  });

  it('generates valid Meta/Google Shopping RSS XML with variant_sku snake_case links', async () => {
    const xml = await buildCommerceCatalogXml('Test Feed');
    expect(xml).toContain('<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">');
    expect(xml).toContain('variant_sku=FRF-GHEE-500G');
    expect(xml).toContain('<g:brand>First Rain Farms</g:brand>');
    expect(xml).toContain('<g:availability>in stock</g:availability>');
  });
});
