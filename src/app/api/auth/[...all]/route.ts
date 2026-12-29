import { toNextJsHandler } from 'better-auth/next-js';
import { NextResponse } from 'next/server';
import {
  getAuth,
  isPrivilegedEmailAccount,
  isPrivilegedPhoneAccount,
} from '@/lib/auth/auth';
import { isDeliverableEmail, normalizeIndianPhoneE164 } from '@/lib/auth/email-guard';
import {
  enforceEmailOtpVerifyRateLimits,
  enforceOtpVerifyRateLimits,
} from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const LEGACY_DOMAIN_COOKIE_NAMES = [
  '__Secure-better-auth.session_token',
  '__Secure-better-auth.state',
  '__Secure-better-auth.session_data',
  '__Secure-better-auth.dont_remember',
] as const;

function shouldClearLegacyDomainCookies(request: Request, pathname: string): boolean {
  const rawHost =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    new URL(request.url).hostname;
  const hostHeader = rawHost.split(',')[0]?.split(':')[0]?.trim().toLowerCase() ?? '';
  if (hostHeader !== 'firstrainfarms.com' && !hostHeader.endsWith('.firstrainfarms.com')) {
    return false;
  }
  return (
    pathname.startsWith('/api/auth/sign-in') ||
    pathname.startsWith('/api/auth/callback') ||
    pathname === '/api/auth/phone-number/verify' ||
    pathname === '/api/auth/sign-out'
  );
}

/**
 * Expire any legacy Domain=firstrainfarms.com Better Auth cookies that previously
 * shadowed host-only __Secure-better-auth.* cookies in browsers after switching cookie scope.
 */
function withLegacyDomainCookieCleanup(request: Request, pathname: string, response: Response): Response {
  if (!shouldClearLegacyDomainCookies(request, pathname)) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const name of LEGACY_DOMAIN_COOKIE_NAMES) {
    headers.append(
      'set-cookie',
      `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Domain=firstrainfarms.com; Path=/; HttpOnly; Secure; SameSite=Lax`,
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function GET(request: Request) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
  const { GET: handler } = toNextJsHandler(getAuth());
  const response = await handler(request);
  return withLegacyDomainCookieCleanup(request, pathname, response);
}

export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, '');

  // Block direct unguarded OTP-send bypass: clients MUST go through guarded Turnstile + Redis routes
  if (pathname === '/api/auth/phone-number/send-otp') {
    return NextResponse.json(
      { error: 'Use /api/auth/otp/send with human verification.', code: 'USE_GUARDED_OTP_SEND_ROUTE' },
      { status: 403 },
    );
  }

  if (pathname === '/api/auth/email-otp/send-verification-otp') {
    return NextResponse.json(
      {
        error: 'Use /api/auth/otp/email/send with human verification.',
        code: 'USE_GUARDED_EMAIL_OTP_SEND_ROUTE',
      },
      { status: 403 },
    );
  }

  // Enforce shared Redis brute-force limits + Staff/Vendor Google-only guard on Email OTP sign-in
  if (pathname === '/api/auth/sign-in/email-otp') {
    const rawBody = await request.text();
    let parsedEmail = '';
    try {
      const json = JSON.parse(rawBody) as { email?: string };
      if (typeof json.email === 'string' && isDeliverableEmail(json.email, false)) {
        parsedEmail = json.email.trim().toLowerCase();
      } else {
        return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      request.headers.get('x-real-ip') ??
      'unknown';

    const [rl, isPrivileged] = await Promise.all([
      enforceEmailOtpVerifyRateLimits({ email: parsedEmail, ip }),
      isPrivilegedEmailAccount(parsedEmail),
    ]);

    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: rl.unavailable
            ? 'Verification service is temporarily unavailable. Please try again shortly.'
            : 'Too many OTP verification attempts. Please wait a few minutes.',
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

    const replayReq = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: rawBody,
    });
    const { POST: handler } = toNextJsHandler(getAuth());
    const response = await handler(replayReq);
    return withLegacyDomainCookieCleanup(request, pathname, response);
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

    const [rl, isPrivileged] = await Promise.all([
      enforceOtpVerifyRateLimits({ phoneE164: parsedPhone, ip }),
      isPrivilegedPhoneAccount(parsedPhone),
    ]);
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

    if (isPrivileged) {
      return NextResponse.json(
        {
          error: 'Team members and village producers must sign in with Google.',
          code: 'STAFF_VENDOR_GOOGLE_REQUIRED',
        },
        { status: 403 },
      );
    }

    const replayReq = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: rawBody,
    });
    const { POST: handler } = toNextJsHandler(getAuth());
    const response = await handler(replayReq);
    return withLegacyDomainCookieCleanup(request, pathname, response);
  }

  const { POST: handler } = toNextJsHandler(getAuth());
  const response = await handler(request);
  return withLegacyDomainCookieCleanup(request, pathname, response);
}
