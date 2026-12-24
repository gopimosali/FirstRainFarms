import type { MetadataRoute } from 'next';
import { getActiveCategories, getAllApprovedProducts } from '@/lib/catalog/queries';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com').replace(
    /\/$/,
    '',
  );
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${baseUrl}/shop`, lastModified: now, changeFrequency: 'daily', priority: 0.95 },
    { url: `${baseUrl}/seasonal`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/gifting`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/global-shipping`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/our-villages`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${baseUrl}/brand`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/track`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
  ];

  try {
    const [categories, products] = await Promise.all([
      getActiveCategories(),
      getAllApprovedProducts(),
    ]);
    for (const cat of categories) {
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
    }
  } catch {
    // Do not publish fake sample URLs on DB outage (S4); keep static URLs only
  }

  // F19: Thin, high-churn /batch/[batchCode] QR pages are intentionally excluded from sitemap & marked noindex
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
