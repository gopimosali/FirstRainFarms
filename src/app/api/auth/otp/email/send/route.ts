import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuth, isPrivilegedEmailAccount } from '@/lib/auth/auth';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { enforceEmailOtpSendRateLimits, verifyTurnstileToken } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const sendEmailOtpSchema = z.object({
  email: z.string().trim().email().max(255),
  turnstile_token: z.string().optional().nullable(),
});

/**
 * Guarded Email OTP send endpoint:
 * 1. Validates deliverable non-synthetic email address.
 * 2. Verifies Cloudflare Turnstile token server-side.
 * 3. Enforces per-email, per-IP, per-/24 subnet, and daily global Upstash Redis rate limits.
 * 4. Blocks Staff/Vendor accounts (Google OAuth mandatory per AGENTS.md Invariant #2).
 * 5. Delegates OTP generation, hashed storage & Microsoft Graph/Resend delivery to Better Auth emailOTP plugin.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = sendEmailOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  if (!isDeliverableEmail(email, false)) {
    return NextResponse.json({ error: 'Enter a valid deliverable email address.' }, { status: 400 });
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  // Run Turnstile, Redis rate limits, and privileged-account check concurrently to cut OTP latency
  const [turnstile, rl, isPrivileged] = await Promise.all([
    verifyTurnstileToken({
      token: parsed.data.turnstile_token,
      remoteIp: ip,
    }),
    enforceEmailOtpSendRateLimits({ email, ip }),
    isPrivilegedEmailAccount(email),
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
          : 'Too many code requests. Please wait a few minutes and try again.',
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
    const internalReq = new Request(
      new URL('/api/auth/email-otp/send-verification-otp', request.url),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, type: 'sign-in' }),
      },
    );
    const authRes = await auth.handler(internalReq);
    if (!authRes.ok) {
      const rawErr = await authRes.text().catch(() => '');
      let message = 'Could not send verification email right now. Please try again.';
      if (rawErr) {
        try {
          const errJson = JSON.parse(rawErr) as { message?: string; error?: string };
          if (errJson.message) message = errJson.message;
          else if (errJson.error) message = errJson.error;
        } catch {
          message = rawErr;
        }
      }
      return NextResponse.json({ error: message }, { status: authRes.status });
    }
    return NextResponse.json({ ok: true, email });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'EMAIL_OTP_SEND_FAILED';
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
