import type { MetadataRoute } from 'next';
import { getAllApprovedProducts } from '@/lib/catalog/queries';
import { CORE_CATEGORIES } from '@/lib/catalog/sample-catalog';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com').replace(
    /\/$/,
    '',
  );
  const products = await getAllApprovedProducts();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${baseUrl}/collections/all`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/seasonal`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/gifting`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/global-shipping`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/our-villages`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
  ];

  for (const cat of CORE_CATEGORIES) {
    entries.push({
      url: `${baseUrl}/collections/${cat.slug}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.85,
    });
  }

  for (const product of products) {
    entries.push({
      url: `${baseUrl}/products/${product.slug}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.8,
    });
    for (const variant of product.variants) {
      for (const batch of variant.batches) {
        entries.push({
          url: `${baseUrl}/batch/${batch.batchCode}`,
          lastModified: now,
          changeFrequency: 'weekly',
          priority: 0.6,
        });
      }
    }
  }

  for (const policy of ['terms', 'privacy', 'shipping', 'refunds']) {
    entries.push({
      url: `${baseUrl}/policies/${policy}`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    });
  }

  return entries;
}
