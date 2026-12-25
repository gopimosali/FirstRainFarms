import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com';
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/vendor',
          '/staff',
          '/account',
          '/cart',
          '/checkout',
          '/order-success',
          '/orders',
          '/track',
          '/batch',
          '/api',
          '/design-system',
        ],
      },
    ],
    sitemap: `${baseUrl.replace(/\/$/, '')}/sitemap.xml`,
  };
}
