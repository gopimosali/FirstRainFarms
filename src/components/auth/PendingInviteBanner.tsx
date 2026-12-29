'use client';

import { ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

interface PendingInviteBannerProps {
  email: string;
  roleLabel: string;
  isVendor: boolean;
  canAcceptDirectly: boolean;
}

export function PendingInviteBanner({
  email,
  roleLabel,
  isVendor,
  canAcceptDirectly,
}: PendingInviteBannerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetHref = isVendor ? '/vendor' : '/admin';
  const consoleLabel = isVendor ? 'Vendor Console' : 'Admin Console';

  async function startGoogleSignIn() {
    const res = await fetch('/api/auth/sign-in/social', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'google',
        callbackURL: targetHref,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.url) {
      throw new Error(data.message ?? data.error ?? 'Could not start Google sign-in.');
    }
    window.location.href = data.url;
  }

  async function handleActivate() {
    setError(null);
    setLoading(true);
    try {
      if (!canAcceptDirectly) {
        await startGoogleSignIn();
        return;
      }

      const res = await fetch('/api/invitations/accept', {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        vendor_id?: string | null;
        code?: string;
        error?: string;
      };

      if (res.ok && data.ok) {
        window.location.href = data.vendor_id ? '/vendor' : '/admin';
        return;
      }

      if (
        data.code === 'FRESH_GOOGLE_SIGNIN_REQUIRED' ||
        data.code === 'GOOGLE_ACCOUNT_REQUIRED'
      ) {
        await startGoogleSignIn();
        return;
      }

      setError(data.error ?? 'Could not activate your invitation. Please sign in with Google.');
      setLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error activating invitation.');
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-frf-terracotta/30 bg-[#F4EEE1] p-5 text-left shadow-2xs">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-frf-forest text-frf-cream">
            <ShieldCheck className="h-4 w-4 text-frf-ochre" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-frf-terracotta">
              Pending Team Invitation
            </p>
            <h2 className="mt-0.5 font-heading text-base font-bold text-frf-forest">
              Activate your {roleLabel} access
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
              {canAcceptDirectly ? (
                <>
                  An active invitation is ready for <strong>{email}</strong>. Activate it now to
                  open your {consoleLabel}.
                </>
              ) : (
                <>
                  An active invitation is waiting for <strong>{email}</strong>. Team &amp; vendor
                  accounts require a fresh Google sign-in to activate access.
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleActivate}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-semibold text-frf-cream transition hover:bg-frf-terracotta disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Activating…</span>
            </>
          ) : (
            <>
              <span>
                {canAcceptDirectly
                  ? `Activate ${consoleLabel}`
                  : 'Continue with Google to Activate'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
        >
          {error}
        </p>
      )}
    </div>
  );
}
