'use client';

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Mail,
  PackageCheck,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

const subscribeNoop = () => () => {};
const getDefaultNextPath = () => '/account';
const getEmptyString = () => '';

function getSafeNextPath(): string {
  if (typeof window === 'undefined') return '/account';
  const nextParam = new URLSearchParams(window.location.search).get('next');
  return nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
    ? nextParam
    : '/account';
}

function getAuthQueryNotice(): string {
  if (typeof window === 'undefined') return '';
  const notice = new URLSearchParams(window.location.search).get('notice');
  if (notice === 'account_closed') {
    return 'Your account has been closed and all active sessions have been signed out.';
  }
  return '';
}

function getAuthQueryError(): string {
  if (typeof window === 'undefined') return '';
  const code = new URLSearchParams(window.location.search).get('error');
  if (!code) return '';
  if (code === 'state_mismatch') {
    return 'Your sign-in session expired or switched domains. Please click Continue with Google again.';
  }
  if (code === 'access_denied') {
    return 'Google sign-in was cancelled. You can try again anytime.';
  }
  return 'Could not complete sign-in. Please try again.';
}

function isValidEmailInput(value: string): boolean {
  const trimmed = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function formatOtpVerifyError(errData: { code?: string; error?: string; message?: string }): string {
  const code = (errData.code ?? '').toUpperCase();
  if (code === 'INVALID_OTP') {
    return 'That code is incorrect. Please check the latest email and try again.';
  }
  if (code === 'OTP_EXPIRED') {
    return 'This code has expired. Tap "Send a new code" below to get a fresh one.';
  }
  if (code === 'TOO_MANY_ATTEMPTS') {
    return 'Too many incorrect tries on this code. Please request a fresh code below.';
  }
  return (
    errData.error ??
    errData.message ??
    'That code is invalid or has expired. Please try again.'
  );
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function LoginPage() {
  const [otpChannel, setOtpChannel] = useState<'email' | 'phone'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'input' | 'otp'>('input');
  const [sentDestination, setSentDestination] = useState('');
  const nextPath = useSyncExternalStore(subscribeNoop, getSafeNextPath, getDefaultNextPath);
  const queryError = useSyncExternalStore(subscribeNoop, getAuthQueryError, getEmptyString);
  const queryNotice = useSyncExternalStore(subscribeNoop, getAuthQueryNotice, getEmptyString);
  const [resendIn, setResendIn] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(
    () => typeof window !== 'undefined' && Boolean(window.turnstile),
  );
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const lastAutoSubmittedOtpRef = useRef<string | null>(null);
  const verifyInFlightRef = useRef(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setInterval(() => {
      setResendIn((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendIn]);

  // Detect already-loaded Turnstile script on SPA revisits (next/script onLoad only fires once)
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || turnstileReady) return;
    const interval = window.setInterval(() => {
      if (window.turnstile) {
        setTurnstileReady(true);
        window.clearInterval(interval);
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [turnstileReady]);

  const isConsoleReturn =
    nextPath.startsWith('/admin') ||
    nextPath.startsWith('/vendor') ||
    nextPath.startsWith('/staff');

  const mountTurnstile = useCallback(() => {
    if (!TURNSTILE_SITE_KEY || step !== 'input') return;
    if (!window.turnstile || !turnstileContainerRef.current) return;
    if (turnstileWidgetIdRef.current) return;

    turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: 'light',
      callback: (token) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(null),
      'error-callback': () => setTurnstileToken(null),
    });
  }, [step]);

  useEffect(() => {
    if (turnstileReady) mountTurnstile();
    return () => {
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileReady, mountTurnstile]);

  function resetTurnstile() {
    setTurnstileToken(null);
    if (turnstileWidgetIdRef.current && window.turnstile) {
      window.turnstile.reset(turnstileWidgetIdRef.current);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (otpChannel === 'email') {
      const cleanEmail = emailInput.trim().toLowerCase();
      if (!isValidEmailInput(cleanEmail)) {
        setError('Please enter a valid email address.');
        return;
      }
      if (TURNSTILE_SITE_KEY && !turnstileToken) {
        setError('Please complete the quick security check below first.');
        return;
      }
      setLoading(true);
      try {
        const res = await fetch('/api/auth/otp/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            turnstile_token: turnstileToken,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          email?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setError(data.error ?? 'Could not send verification email right now. Please try again.');
          resetTurnstile();
          return;
        }
        setSentDestination(data.email ?? cleanEmail);
        setOtp('');
        setResendIn(30);
        setStep('otp');
      } catch {
        setError('Network error sending verification code. Please check your connection.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (phoneDigits.length !== 10) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the quick security check below first.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: `+91${phoneDigits}`,
          turnstile_token: turnstileToken,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        phone_e164?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Could not send OTP right now. Please try again.');
        resetTurnstile();
        return;
      }
      setSentDestination(data.phone_e164 ?? `+91${phoneDigits}`);
      setOtp('');
      setResendIn(30);
      setStep('otp');
    } catch {
      setError('Network error sending OTP. Please check your connection.');
    } finally {
      setLoading(false);
    }
  }

  const submitVerifyOtp = useCallback(
    async (rawCode: string) => {
      if (verifyInFlightRef.current) return;
      const cleanOtp = rawCode.trim();
      if (cleanOtp.length !== 6) {
        setError(
          otpChannel === 'email'
            ? 'Please enter the 6-digit code sent to your email.'
            : 'Please enter the 6-digit code sent to your phone.',
        );
        return;
      }
      verifyInFlightRef.current = true;
      setError(null);
      setLoading(true);
      let navigating = false;
      try {
        const endpoint =
          otpChannel === 'email' ? '/api/auth/sign-in/email-otp' : '/api/auth/phone-number/verify';
        const payload =
          otpChannel === 'email'
            ? { email: sentDestination, otp: cleanOtp }
            : { phoneNumber: sentDestination, code: cleanOtp };

        const res = await fetch(endpoint, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            code?: string;
            error?: string;
            message?: string;
          };
          setError(formatOtpVerifyError(errData));
          return;
        }
        // Keep loading/redirecting locked so the form never flickers back to "enter code / resend"
        // while the browser navigates to the signed-in destination.
        navigating = true;
        setRedirecting(true);
        window.location.replace(getSafeNextPath());
      } catch {
        setError('Network error verifying your code. Please try again.');
      } finally {
        if (!navigating) {
          verifyInFlightRef.current = false;
          setLoading(false);
        }
      }
    },
    [otpChannel, sentDestination],
  );

  // Auto-submit once when 6 clean digits are entered or pasted
  useEffect(() => {
    if (step !== 'otp' || loading || redirecting) return;
    if (otp.length === 6 && lastAutoSubmittedOtpRef.current !== otp) {
      lastAutoSubmittedOtpRef.current = otp;
      void submitVerifyOtp(otp);
    } else if (otp.length < 6) {
      lastAutoSubmittedOtpRef.current = null;
    }
  }, [step, otp, loading, redirecting, submitVerifyOtp]);

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    lastAutoSubmittedOtpRef.current = otp;
    await submitVerifyOtp(otp);
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    try {
      const safeNext = getSafeNextPath();
      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: safeNext,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        setError(data.message ?? data.error ?? 'Could not start Google sign-in. Please try again.');
        setGoogleLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      setError('Network error starting Google sign-in.');
      setGoogleLoading(false);
    }
  }

  const googleButton = (
    <button
      type="button"
      disabled={googleLoading}
      onClick={handleGoogleSignIn}
      className={`flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-60 ${
        isConsoleReturn
          ? 'bg-frf-forest text-white shadow-xs hover:bg-frf-terracotta'
          : 'border border-stone-200 bg-white text-stone-800 shadow-2xs hover:border-frf-terracotta/50 hover:bg-[#FAF8F3]'
      }`}
    >
      <GoogleGlyph />
      <span>{googleLoading ? 'Opening Google…' : 'Continue with Google'}</span>
    </button>
  );

  const canSubmitInput =
    !loading &&
    (otpChannel === 'email' ? isValidEmailInput(emailInput) : phoneDigits.length === 10) &&
    (!TURNSTILE_SITE_KEY || Boolean(turnstileToken));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
      {TURNSTILE_SITE_KEY && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => setTurnstileReady(true)}
        />
      )}

      <div className="grid overflow-hidden rounded-3xl border border-stone-200/90 bg-white shadow-[0_14px_45px_rgba(30,63,50,0.06)] lg:grid-cols-12">
        {/* Left Editorial Brand Panel (Desktop) */}
        <aside className="hidden flex-col justify-between border-r border-stone-200/80 bg-[#F4EEE1] p-9 lg:col-span-5 lg:flex">
          <div>
            <Image
              src="/brand/logos/logo-horizontal-light.webp"
              alt="First Rain Farms"
              width={180}
              height={45}
              priority
              className="h-9 w-auto"
            />
            <p className="mt-4 font-accent text-lg italic text-frf-terracotta">
              Life Grows Here, Naturally.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-stone-700">
              Pure village-crafted ghee, cold-pressed oils, heirloom spices, and traditional
              pickles — sent directly from verified Indian farms.
            </p>

            <div className="relative mt-6 aspect-[16/9] w-full overflow-hidden rounded-2xl border border-stone-300/60 bg-white shadow-xs">
              <Image
                src="https://cdn.firstrainfarms.com/banners/about-us-banner.webp"
                alt="First Rain Farms village farmland"
                fill
                sizes="420px"
                className="object-cover"
              />
            </div>
          </div>

          <ul className="mt-8 space-y-3.5 text-xs text-stone-700">
            <li className="flex items-start gap-2.5">
              <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-frf-terracotta" />
              <span>
                <strong className="text-stone-900">Live order &amp; batch tracking</strong> — check
                courier updates and farm harvest dates anytime.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-frf-terracotta" />
              <span>
                <strong className="text-stone-900">Instant GST invoices</strong> — download bills
                and payment receipts in one tap.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-frf-terracotta" />
              <span>
                <strong className="text-stone-900">First Rain Wallet</strong> — apply store credits
                and faster address fill at checkout.
              </span>
            </li>
          </ul>
        </aside>

        {/* Right Clean Sign-In Workspace */}
        <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7 lg:p-12">
          <div className="mx-auto w-full max-w-md">
            {/* Compact Mobile Brand Mark */}
            <div className="mb-5 flex items-center gap-3 lg:hidden">
              <Image
                src="/brand/logos/logo-circular-icon.webp"
                alt="First Rain Farms"
                width={44}
                height={44}
                priority
                className="h-11 w-11 shrink-0"
              />
              <div>
                <p className="font-heading text-sm font-bold text-stone-900">First Rain Farms</p>
                <p className="font-accent text-xs italic text-frf-terracotta">
                  Life Grows Here, Naturally.
                </p>
              </div>
            </div>

            <h1 className="font-heading text-2xl font-bold tracking-tight text-stone-900 sm:text-[28px]">
              {step === 'input' ? 'Sign in or create account' : 'Enter verification code'}
            </h1>
            <p className="mt-1.5 text-sm text-stone-600">
              {step === 'input'
                ? 'Quick, passwordless sign-in with Email OTP, Mobile OTP, or Google.'
                : otpChannel === 'email'
                  ? `We sent a 6-digit code to ${sentDestination}. Check your inbox to continue.`
                  : `We sent a 6-digit code to ${sentDestination}.`}
            </p>

            {isConsoleReturn && step === 'input' && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-frf-terracotta/25 bg-[#F4EEE1]/70 px-3.5 py-2.5 text-xs text-stone-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-frf-terracotta" />
                <span>
                  Signing in to continue to your workspace — use your invited{' '}
                  <strong>Google account</strong> below.
                </span>
              </div>
            )}

            {queryNotice && !error && !queryError && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-frf-forest/20 bg-frf-cream/80 px-4 py-3 text-xs font-medium text-frf-forest"
              >
                {queryNotice}
              </div>
            )}

            {(error || queryError) && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
              >
                {error || queryError}
              </div>
            )}

            {/* When returning to Admin/Vendor/Staff console, prioritize Google right at top */}
            {isConsoleReturn && step === 'input' && (
              <div className="mt-6">
                {googleButton}
                <div className="my-6 flex items-center gap-3 text-xs text-stone-400">
                  <span className="h-px flex-1 bg-stone-200" />
                  <span>or sign in as a customer with OTP</span>
                  <span className="h-px flex-1 bg-stone-200" />
                </div>
              </div>
            )}

            {step === 'input' ? (
              <form
                onSubmit={handleSendOtp}
                className={isConsoleReturn ? 'space-y-4' : 'mt-6 space-y-4'}
              >
                {/* Segmented Email OTP / Mobile OTP channel switcher (44px+ touch targets) */}
                <div
                  role="tablist"
                  aria-label="Sign-in method"
                  className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-[#FAF8F3] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={otpChannel === 'email'}
                    onClick={() => {
                      setOtpChannel('email');
                      setError(null);
                    }}
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${
                      otpChannel === 'email'
                        ? 'bg-white text-frf-forest shadow-2xs ring-1 ring-stone-200/80'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Mail className="h-4 w-4 shrink-0" />
                    <span>Email OTP</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={otpChannel === 'phone'}
                    onClick={() => {
                      setOtpChannel('phone');
                      setError(null);
                    }}
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${
                      otpChannel === 'phone'
                        ? 'bg-white text-frf-forest shadow-2xs ring-1 ring-stone-200/80'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Smartphone className="h-4 w-4 shrink-0" />
                    <span>Mobile (+91)</span>
                  </button>
                </div>

                {otpChannel === 'email' ? (
                  <div>
                    <label
                      htmlFor="login-email"
                      className="mb-1.5 block text-xs font-semibold text-stone-800"
                    >
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      required
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      className="h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-medium text-stone-900 placeholder:text-stone-400 transition focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="login-phone"
                      className="mb-1.5 block text-xs font-semibold text-stone-800"
                    >
                      Mobile Number (WhatsApp or SMS)
                    </label>
                    <div className="flex h-12 overflow-hidden rounded-xl border border-stone-300 bg-white transition focus-within:border-frf-terracotta focus-within:ring-2 focus-within:ring-frf-terracotta/15">
                      <span className="flex shrink-0 items-center border-r border-stone-200 bg-stone-50 px-3.5 text-sm font-semibold text-stone-700">
                        🇮🇳 +91
                      </span>
                      <input
                        id="login-phone"
                        required
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        maxLength={10}
                        value={phoneDigits}
                        onChange={(e) =>
                          setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder="98765 43210"
                        className="h-full w-full bg-transparent px-3.5 text-sm font-medium tracking-wide text-stone-900 placeholder:text-stone-400 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {TURNSTILE_SITE_KEY && (
                  <div className="flex min-h-[65px] flex-col items-center justify-center gap-1">
                    <div ref={turnstileContainerRef} />
                    {!turnstileToken && (
                      <p className="text-[11px] text-stone-400">
                        {turnstileReady
                          ? 'Completing quick security check…'
                          : 'Loading security check…'}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!canSubmitInput}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-frf-forest px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>
                    {loading
                      ? 'Sending code…'
                      : otpChannel === 'email'
                        ? 'Get OTP via Email'
                        : 'Get OTP on WhatsApp / SMS'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="login-otp"
                    className="mb-1.5 block text-xs font-semibold text-stone-800"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="login-otp"
                    required
                    autoFocus
                    disabled={loading || redirecting}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                      if (pasted) {
                        e.preventDefault();
                        setOtp(pasted);
                      }
                    }}
                    placeholder="• • • • • •"
                    className="h-13 w-full rounded-xl border border-stone-300 bg-white px-4 text-center font-mono text-xl font-bold tracking-[0.45em] text-stone-900 placeholder:tracking-[0.25em] placeholder:text-stone-300 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15 disabled:bg-stone-50 disabled:text-stone-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || redirecting || otp.length !== 6}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-frf-forest px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-75"
                >
                  {loading || redirecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  <span>
                    {redirecting
                      ? 'Verified! Opening your account…'
                      : loading
                        ? 'Verifying code…'
                        : 'Verify & Sign In'}
                  </span>
                </button>

                {!redirecting && (
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setStep('input');
                        setOtp('');
                        setError(null);
                        setTurnstileToken(null);
                      }}
                      className="inline-flex min-h-10 items-center gap-1 font-semibold text-stone-600 hover:text-stone-900 disabled:opacity-50"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {otpChannel === 'email' ? 'Change email' : 'Change number'}
                    </button>

                    {resendIn > 0 ? (
                      <span className="text-stone-400">Resend in {resendIn}s</span>
                    ) : (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setStep('input');
                          setTurnstileToken(null);
                        }}
                        className="min-h-10 font-semibold text-frf-terracotta hover:underline disabled:opacity-50"
                      >
                        Send a new code
                      </button>
                    )}
                  </div>
                )}
              </form>
            )}

            {/* Standard customer view: Google option below divider */}
            {!isConsoleReturn && step === 'input' && (
              <>
                <div className="my-6 flex items-center gap-3 text-xs text-stone-400">
                  <span className="h-px flex-1 bg-stone-200" />
                  <span>or continue with</span>
                  <span className="h-px flex-1 bg-stone-200" />
                </div>

                {googleButton}

                <p className="mt-2.5 text-center text-[11px] text-stone-500">
                  Team members &amp; village farmers sign in with Google.
                </p>
              </>
            )}

            {/* Guest order tracking shortcut & legal note */}
            <div className="mt-7 space-y-3 border-t border-stone-100 pt-5 text-center">
              <p className="text-xs text-stone-600">
                Just checking on a delivery?{' '}
                <Link
                  href="/track"
                  className="font-semibold text-frf-terracotta hover:underline"
                >
                  Track your order without signing in →
                </Link>
              </p>
              <p className="flex flex-wrap items-center justify-center gap-1 text-[11px] text-stone-500">
                <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
                <span>Secure passwordless login ·</span>
                <Link href="/policies/terms" className="underline hover:text-stone-800">
                  Terms
                </Link>
                <span>&amp;</span>
                <Link href="/policies/privacy" className="underline hover:text-stone-800">
                  Privacy Policy
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
