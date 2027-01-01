'use client';

import { Bell, Calendar, CheckCircle2, Mail, MapPin, Sparkles, User, X } from 'lucide-react';
import Script from 'next/script';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { SeasonalWindowStatus } from '@/lib/catalog/seasonal';
import type { SeasonalInterestSource } from '@/lib/seasonal-interest/validation';

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

export interface SeasonalInterestFormProps {
  productId: string;
  productTitle: string;
  villageOrigin: string;
  variantId?: string | null;
  variantLabel?: string | null;
  seasonLabel?: string | null;
  windowRangeLabel?: string | null;
  seasonStatus: SeasonalWindowStatus;
  source: SeasonalInterestSource;
  compact?: boolean;
  autoFocusName?: boolean;
  nameInputRef?: React.RefObject<HTMLInputElement | null>;
  onSuccess?: () => void;
}

export function SeasonalInterestForm({
  productId,
  productTitle,
  villageOrigin,
  variantId,
  variantLabel,
  seasonLabel,
  windowRangeLabel,
  seasonStatus,
  source,
  compact = false,
  autoFocusName = false,
  nameInputRef,
  onSuccess,
}: SeasonalInterestFormProps) {
  const formId = useId();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(
    () => typeof window !== 'undefined' && Boolean(window.turnstile),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string>('');

  const internalNameRef = useRef<HTMLInputElement | null>(null);
  const resolvedNameRef = nameInputRef ?? internalNameRef;
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (autoFocusName) {
      resolvedNameRef.current?.focus();
    }
  }, [autoFocusName, resolvedNameRef]);

  const mountTurnstile = useCallback(() => {
    if (!TURNSTILE_SITE_KEY || successMessage) return;
    if (typeof window === 'undefined' || !window.turnstile || !turnstileContainerRef.current) return;
    if (turnstileWidgetIdRef.current) return;

    turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: 'light',
      callback: (token) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(null),
      'error-callback': () => setTurnstileToken(null),
    });
  }, [successMessage]);

  useEffect(() => {
    if (turnstileReady) mountTurnstile();
    return () => {
      if (turnstileWidgetIdRef.current && typeof window !== 'undefined' && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileReady, mountTurnstile]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanedName = fullName.trim();
    const cleanedEmail = email.trim().toLowerCase();

    if (cleanedName.length < 2) {
      setError('Please enter your full name.');
      resolvedNameRef.current?.focus();
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the quick security check below before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(productId)}/interest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: cleanedName,
          email: cleanedEmail,
          variant_id: variantId ?? null,
          source,
          website,
          turnstile_token: turnstileToken,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Could not save your interest right now. Please try again.');
        setTurnstileToken(null);
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
        }
        return;
      }

      setSubmittedEmail(cleanedEmail);
      setSuccessMessage(
        data.message ??
          `Thank you! We'll email ${cleanedEmail} as soon as ${productTitle} opens for the season.`,
      );
      onSuccess?.();
    } catch {
      setError('Network error while saving your interest. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  }

  const headingText =
    seasonStatus === 'ENDED'
      ? 'Show Interest for Next Season'
      : seasonStatus === 'IN_SEASON'
        ? 'Notify Me When Next Fresh Batch Opens'
        : 'Show Interest in This Seasonal Harvest';

  const helperText =
    seasonStatus === 'ENDED'
      ? `This harvest from ${villageOrigin} has closed for now. Share your full name and email and we will notify you first when next season opens.`
      : seasonStatus === 'IN_SEASON'
        ? `This seasonal batch from ${villageOrigin} is currently sold out. Leave your full name and email to hear first when the next harvest lot is packed.`
        : `Share your full name and email. We will write to you as soon as our partner farmers in ${villageOrigin} open this seasonal harvest.`;

  if (successMessage) {
    return (
      <div className="rounded-2xl border border-frf-sage/40 bg-frf-cream/80 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-frf-forest text-frf-ochre">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-frf-sage">
              Interest Saved
            </p>
            <p className="mt-1 text-sm font-semibold text-frf-forest">{successMessage}</p>
            <p className="mt-1.5 text-xs text-frf-forest/70">
              Early harvest notice will be sent to{' '}
              <span className="font-mono font-semibold text-frf-forest">{submittedEmail}</span>
              {variantLabel ? ` · Preferred pack: ${variantLabel}` : ''}.
            </p>
            <button
              type="button"
              onClick={() => {
                setSuccessMessage(null);
                setFullName('');
                setEmail('');
                setTurnstileToken(null);
              }}
              className="mt-3 inline-flex min-h-9 items-center text-xs font-semibold text-frf-terracotta underline underline-offset-4 hover:text-frf-forest"
            >
              Add another name or email
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-frf-ochre/40 bg-frf-cream/75 ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      }`}
    >
      {TURNSTILE_SITE_KEY && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => setTurnstileReady(true)}
        />
      )}

      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-frf-forest text-frf-ochre">
          <Bell className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="font-heading text-sm font-bold text-frf-forest sm:text-base">
            {headingText}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">{helperText}</p>
          {(seasonLabel || windowRangeLabel) && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-frf-terracotta">
              <Calendar className="h-3 w-3 shrink-0" />
              <span>{[seasonLabel, windowRangeLabel].filter(Boolean).join(' · ')}</span>
            </p>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
          >
            {error}
          </div>
        )}

        {/* Hidden honeypot field */}
        <div className="hidden" aria-hidden="true">
          <label htmlFor={`${formId}-website`}>Website</label>
          <input
            id={`${formId}-website`}
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${formId}-full-name`}
              className="mb-1 block text-xs font-semibold text-frf-forest"
            >
              Full Name <span className="text-frf-terracotta">*</span>
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
              <input
                ref={resolvedNameRef}
                id={`${formId}-full-name`}
                name="full_name"
                type="text"
                required
                autoComplete="name"
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Lakshmi Narayana"
                className="min-h-11 w-full rounded-xl border border-frf-forest/20 bg-white pl-9 pr-3 text-sm text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${formId}-email`}
              className="mb-1 block text-xs font-semibold text-frf-forest"
            >
              Email Address <span className="text-frf-terracotta">*</span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
              <input
                id={`${formId}-email`}
                name="email"
                type="email"
                required
                autoComplete="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-11 w-full rounded-xl border border-frf-forest/20 bg-white pl-9 pr-3 text-sm text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
              />
            </div>
          </div>
        </div>

        {TURNSTILE_SITE_KEY && (
          <div className="flex min-h-[65px] items-center">
            <div ref={turnstileContainerRef} />
          </div>
        )}

        <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="submit"
            disabled={submitting || (Boolean(TURNSTILE_SITE_KEY) && !turnstileToken)}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-frf-forest px-5 py-2.5 text-xs font-semibold text-frf-cream shadow-xs transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-frf-ochre" />
            <span>{submitting ? 'Saving your interest…' : 'Notify Me When Harvest Opens'}</span>
          </button>
          <p className="text-[11px] text-frf-forest/60">
            One honest harvest alert — no spam.
          </p>
        </div>
      </form>
    </div>
  );
}

export function SeasonalInterestModal({
  open,
  onClose,
  productId,
  productTitle,
  villageOrigin,
  variantId,
  variantLabel,
  seasonLabel,
  windowRangeLabel,
  seasonStatus,
  source,
}: Omit<SeasonalInterestFormProps, 'compact' | 'autoFocusName' | 'nameInputRef'> & {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Show interest in ${productTitle}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-frf-forest/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-3xl border border-frf-forest/15 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-frf-terracotta">
              <MapPin className="h-3 w-3 shrink-0" />
              {villageOrigin}
            </p>
            <h2 className="mt-0.5 font-heading text-lg font-bold leading-snug text-frf-forest">
              {productTitle}
            </h2>
            {variantLabel && (
              <p className="mt-0.5 text-xs text-frf-forest/65">Selected pack: {variantLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close seasonal interest dialog"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-frf-forest/15 bg-frf-cream/60 text-frf-forest transition-colors hover:bg-frf-forest hover:text-frf-cream"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <SeasonalInterestForm
          productId={productId}
          productTitle={productTitle}
          villageOrigin={villageOrigin}
          variantId={variantId}
          variantLabel={variantLabel}
          seasonLabel={seasonLabel}
          windowRangeLabel={windowRangeLabel}
          seasonStatus={seasonStatus}
          source={source}
          compact
          autoFocusName
        />
      </div>
    </div>
  );
}
