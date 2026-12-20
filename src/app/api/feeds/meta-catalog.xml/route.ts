import { NextResponse } from 'next/server';
import { buildCommerceCatalogXml } from '@/lib/feeds/catalog-xml';

export const revalidate = 3600;

export async function GET() {
  try {
    const xml = await buildCommerceCatalogXml('First Rain Farms — Meta Commerce Catalog');
    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=600',
      },
    });
  } catch {
    return new NextResponse('Service Unavailable', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
