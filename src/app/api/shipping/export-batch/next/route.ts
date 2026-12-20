import { and, asc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema } from '@/lib/db';
import { exportBatchNextQuerySchema } from '@/lib/url/query-params';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = exportBatchNextQuerySchema.safeParse({
    destination_country_code: searchParams.get('destination_country_code') ?? 'US',
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid destination_country_code' },
      { status: 400 },
    );
  }

  const countryCode = parsed.data.destination_country_code;
  if (countryCode === 'IN') {
    return NextResponse.json({
      is_export: false,
      destination_country_code: 'IN',
      message: 'Domestic Indian delivery ships daily.',
    });
  }

  const db = getDb();
  const rates = await db
    .select()
    .from(schema.shippingZoneRates)
    .where(eq(schema.shippingZoneRates.isActive, true))
    .orderBy(asc(schema.shippingZoneRates.minWeightGrams));

  const matchingRates = rates.filter((r) => (r.countryCodesJson ?? []).includes(countryCode));
  const corridor = matchingRates[0]?.corridor ?? 'ROW';

  const [openBatch] = await db
    .select()
    .from(schema.exportDispatchBatches)
    .where(
      and(
        eq(schema.exportDispatchBatches.corridor, corridor),
        eq(schema.exportDispatchBatches.status, 'OPEN'),
      ),
    )
    .orderBy(asc(schema.exportDispatchBatches.cutoffAt))
    .limit(1);

  return NextResponse.json({
    is_export: true,
    destination_country_code: countryCode,
    corridor,
    next_batch: openBatch
      ? {
          id: openBatch.id,
          batch_code: openBatch.batchCode,
          cutoff_at: openBatch.cutoffAt.toISOString(),
          scheduled_dispatch_date: openBatch.scheduledDispatchDate,
          courier_provider: openBatch.courierProvider,
        }
      : null,
    slabs: matchingRates.map((r) => ({
      min_weight_grams: r.minWeightGrams,
      max_weight_grams: r.maxWeightGrams,
      base_rate_paise: r.baseRatePaise,
      min_order_paise: r.minOrderPaise,
      free_above_paise: r.freeAbovePaise,
      estimated_transit_days: r.estimatedTransitDays,
    })),
  });
}
