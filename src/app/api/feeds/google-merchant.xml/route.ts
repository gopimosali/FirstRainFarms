import { buildCommerceCatalogXml } from '@/lib/feeds/catalog-xml';

export const revalidate = 3600;

export async function GET() {
  const xml = await buildCommerceCatalogXml('First Rain Farms — Google Merchant Center Feed');
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
