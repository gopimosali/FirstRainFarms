import { toNextJsHandler } from 'better-auth/next-js';
import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth/auth';
import { normalizeIndianPhoneE164 } from '@/lib/auth/email-guard';
import { enforceOtpVerifyRateLimits } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { GET: handler } = toNextJsHandler(getAuth());
  return handler(request);
}

export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, '');

  // Block direct unguarded OTP-send bypass: clients MUST go through /api/auth/otp/send (Turnstile + Redis limits)
  if (pathname === '/api/auth/phone-number/send-otp') {
    return NextResponse.json(
      { error: 'Use /api/auth/otp/send with human verification.', code: 'USE_GUARDED_OTP_SEND_ROUTE' },
      { status: 403 },
    );
  }

  // Enforce shared Redis brute-force limits on OTP verification before invoking Better Auth
  if (pathname === '/api/auth/phone-number/verify') {
    const rawBody = await request.text();
    let parsedPhone = 'unknown';
    try {
      const json = JSON.parse(rawBody) as { phoneNumber?: string };
      if (typeof json.phoneNumber === 'string' && json.phoneNumber.trim()) {
        parsedPhone = normalizeIndianPhoneE164(json.phoneNumber);
      }
    } catch {
      return NextResponse.json(
        { error: 'Enter a valid Indian (+91) mobile number.' },
        { status: 400 },
      );
    }

    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      request.headers.get('x-real-ip') ??
      'unknown';

    const rl = await enforceOtpVerifyRateLimits({ phoneE164: parsedPhone, ip });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: rl.unavailable
            ? 'Verification service is temporarily unavailable. Please try again shortly.'
            : 'Too many OTP verification attempts. Please wait 15 minutes.',
          code: rl.reason,
        },
        { status: rl.unavailable ? 503 : 429 },
      );
    }

    const replayReq = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: rawBody,
    });
    const { POST: handler } = toNextJsHandler(getAuth());
    return handler(replayReq);
  }

  const { POST: handler } = toNextJsHandler(getAuth());
  return handler(request);
}
