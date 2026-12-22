'use client';

import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { ArrowRight, Lock, Phone, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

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

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneE164, setPhoneE164] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const mountTurnstile = useCallback(() => {
    if (!TURNSTILE_SITE_KEY || step !== 'phone') return;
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

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the human verification check first.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          turnstile_token: turnstileToken,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; phone_e164?: string; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Could not send OTP.');
        setTurnstileToken(null);
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
        }
        return;
      }
      setPhoneE164(data.phone_e164 ?? phone);
      setStep('otp');
    } catch {
      setError('Network error sending OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/phone-number/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: phoneE164, code: otp }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errData.error ?? 'Invalid or expired OTP code. Please try again.');
        return;
      }
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const safeNext =
        nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
          ? nextParam
          : '/account';
      router.push(safeNext);
      router.refresh();
    } catch {
      setError('Network error verifying OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    try {
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const safeNext =
        nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
          ? nextParam
          : '/account';

      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: safeNext,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string; error?: string };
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

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6 lg:py-16">
      {TURNSTILE_SITE_KEY && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => setTurnstileReady(true)}
        />
      )}

      <div className="frf-paper-card rounded-3xl p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
          First Rain Farms Account
        </p>
        <h1 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
          Sign In to Your Pantry
        </h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Track orders, view GST invoices, and use your First Rain Wallet credits.
        </p>

        {error && (
          <div className="mt-4 rounded-2xl border border-frf-terracotta/40 bg-frf-terracotta/10 px-4 py-3 text-xs font-medium text-frf-terracotta">
            {error}
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-frf-forest">
                Indian Mobile Number (WhatsApp / SMS OTP)
              </span>
              <div className="relative mt-1.5">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/50" />
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  className="h-12 w-full rounded-xl border border-frf-forest/20 bg-white pl-10 pr-4 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
                />
              </div>
            </label>

            {TURNSTILE_SITE_KEY && (
              <div className="flex justify-center pt-1">
                <div ref={turnstileContainerRef} />
              </div>
            )}

            <button
              type="submit"
              disabled={loading || (Boolean(TURNSTILE_SITE_KEY) && !turnstileToken)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-50"
            >
              {loading ? 'Sending OTP…' : 'Send WhatsApp / SMS OTP'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
            <p className="text-xs text-frf-forest/75">
              Enter the 6-digit code sent to <strong>{phoneE164}</strong>.
            </p>
            <input
              required
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="6-digit OTP"
              className="h-12 w-full rounded-xl border border-frf-forest/20 bg-white px-4 text-center font-mono text-lg tracking-[0.35em] text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {loading ? 'Verifying…' : 'Verify & Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setTurnstileToken(null);
              }}
              className="w-full text-xs font-semibold text-frf-forest/70 underline"
            >
              Change mobile number
            </button>
          </form>
        )}

        <div className="my-6 flex items-center gap-3 text-xs text-frf-forest/45">
          <span className="h-px flex-1 bg-frf-forest/15" />
          <span>or</span>
          <span className="h-px flex-1 bg-frf-forest/15" />
        </div>

        <button
          type="button"
          disabled={googleLoading}
          onClick={handleGoogleSignIn}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-frf-forest/25 bg-white px-6 text-sm font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-60"
        >
          {googleLoading
            ? 'Redirecting to Google…'
            : 'Continue with Google (Customers, Staff & Farmers)'}
        </button>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-frf-forest/65">
          <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
          Database-backed sessions · Protected by Turnstile
        </p>
      </div>
    </div>
  );
}
