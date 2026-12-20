import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const base = {
    service: 'first-rain-farms',
    region: process.env.VERCEL_REGION ?? 'local',
    timestamp: new Date().toISOString(),
  };

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({
      status: 'ok',
      ...base,
      database: 'fallback',
    });
  }

  try {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.products)
      .where(eq(schema.products.approvalStatus, 'APPROVED'));

    return NextResponse.json({
      status: 'ok',
      ...base,
      database: 'connected',
      approved_products: row?.count ?? 0,
    });
  } catch {
    return NextResponse.json(
      {
        status: 'degraded',
        ...base,
        database: 'error',
      },
      { status: 503 },
    );
  }
}
