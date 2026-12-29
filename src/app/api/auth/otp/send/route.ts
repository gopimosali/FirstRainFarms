import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuth, isPrivilegedPhoneAccount } from '@/lib/auth/auth';
import { normalizeIndianPhoneE164 } from '@/lib/auth/email-guard';
import { enforceOtpSendRateLimits, verifyTurnstileToken } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const sendOtpSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  turnstile_token: z.string().optional().nullable(),
});

/**
 * Guarded Phone OTP send endpoint (S3):
 * 1. Restricts strictly to Indian +91 mobile numbers (blocks SMS-toll pumping).
 * 2. Verifies Cloudflare Turnstile token server-side.
 * 3. Enforces per-phone, per-IP, per-/24 subnet, and daily global Upstash Redis rate limits.
 * 4. Delegates OTP generation & storage to Better Auth phoneNumber plugin (WhatsApp-first + MSG91 fallback).
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = sendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid 10-digit Indian mobile number.' }, { status: 400 });
  }

  let phoneE164: string;
  try {
    phoneE164 = normalizeIndianPhoneE164(parsed.data.phone);
  } catch {
    return NextResponse.json(
      { error: 'Phone OTP login is available for Indian (+91) mobile numbers only.' },
      { status: 400 },
    );
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const [turnstile, rl, isPrivileged] = await Promise.all([
    verifyTurnstileToken({
      token: parsed.data.turnstile_token,
      remoteIp: ip,
    }),
    enforceOtpSendRateLimits({ phoneE164, ip }),
    isPrivilegedPhoneAccount(phoneE164),
  ]);
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: 'Please complete the human verification check.', code: turnstile.error },
      { status: 403 },
    );
  }

  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: rl.unavailable
          ? 'OTP rate-limiting service is temporarily unavailable. Please try again later.'
          : 'Too many OTP requests. Please wait 15 minutes and try again.',
        code: rl.reason,
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  if (isPrivileged) {
    return NextResponse.json(
      {
        error: 'Team members and village producers must sign in with Google.',
        code: 'STAFF_VENDOR_GOOGLE_REQUIRED',
      },
      { status: 403 },
    );
  }

  try {
    const auth = getAuth();
    const internalReq = new Request(new URL('/api/auth/phone-number/send-otp', request.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber: phoneE164 }),
    });
    const authRes = await auth.handler(internalReq);
    if (!authRes.ok) {
      const errBody = await authRes.text().catch(() => 'OTP_SEND_FAILED');
      return NextResponse.json({ error: errBody || 'OTP_SEND_FAILED' }, { status: authRes.status });
    }
    return NextResponse.json({ ok: true, phone_e164: phoneE164 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'OTP_SEND_FAILED';
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
