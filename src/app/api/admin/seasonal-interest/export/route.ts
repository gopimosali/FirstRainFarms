import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth/guards';
import {
  getAdminSeasonalInterestData,
  type SeasonalInterestStatusFilter,
} from '@/lib/seasonal-interest/queries';
import { csvSafeCell } from '@/lib/seasonal-interest/validation';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = new Set<SeasonalInterestStatusFilter>(['ALL', 'PENDING', 'NOTIFIED']);

export async function GET(request: Request) {
  try {
    await requirePermission('customers:read');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const url = new URL(request.url);
  const rawProductId = url.searchParams.get('product_id')?.trim() || null;
  if (rawProductId && !UUID_RE.test(rawProductId)) {
    return NextResponse.json({ error: 'Invalid product_id filter.' }, { status: 400 });
  }

  const rawStatus = (url.searchParams.get('status') ?? 'ALL').toUpperCase();
  const status: SeasonalInterestStatusFilter = VALID_STATUSES.has(
    rawStatus as SeasonalInterestStatusFilter,
  )
    ? (rawStatus as SeasonalInterestStatusFilter)
    : 'ALL';

  const searchQuery = url.searchParams.get('search_query')?.trim() || '';

  const { items } = await getAdminSeasonalInterestData({
    productId: rawProductId,
    status,
    searchQuery,
    limit: 500,
  });

  const header = [
    'Full Name',
    'Email',
    'Product',
    'Preferred Pack',
    'Season Label',
    'Season Starts On',
    'Source',
    'Status',
    'Signed Up UTC',
    'Notified At UTC',
  ];

  const lines = [
    header.map(csvSafeCell).join(','),
    ...items.map((item) =>
      [
        item.fullName,
        item.email,
        item.productTitle,
        item.variantLabel ?? '',
        item.seasonLabel ?? '',
        item.seasonStartsOn ?? '',
        item.source,
        item.notifiedAt ? 'NOTIFIED' : 'PENDING',
        item.createdAt,
        item.notifiedAt ?? '',
      ]
        .map(csvSafeCell)
        .join(','),
    ),
  ];

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="first-rain-farms-seasonal-interest.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
