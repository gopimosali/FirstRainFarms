import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'health',
    identifier: ip,
    requests: 60,
    window: '1 m',
    failOpen: true,
  });
  if (!rl.allowed) {
    return NextResponse.json({ status: 'rate_limited' }, { status: 429 });
  }

  const base = {
    service: 'first-rain-farms',
    region: process.env.VERCEL_REGION ?? 'local',
    rate_limiter: rl.unavailable ? 'unconfigured' : 'connected',
    timestamp: new Date().toISOString(),
  };

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { status: 'ok', ...base, database: 'unconfigured' },
      { headers: { 'Cache-Control': 'private, max-age=5' } },
    );
  }

  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);

    return NextResponse.json(
      { status: 'ok', ...base, database: 'connected' },
      { headers: { 'Cache-Control': 'private, max-age=5' } },
    );
  } catch {
    return NextResponse.json(
      { status: 'degraded', ...base, database: 'error' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
