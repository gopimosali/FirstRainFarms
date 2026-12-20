import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'first-rain-farms',
    region: process.env.VERCEL_REGION ?? 'local',
    timestamp: new Date().toISOString(),
  });
}
