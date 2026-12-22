'use client';

import { ArrowLeft, Lock, LogIn, RefreshCw, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

export function ConsoleErrorView({
  error,
  reset,
  homeHref,
  homeLabel,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref: string;
  homeLabel: string;
}) {
  const code = error.message;
  const isUnauthorized = code === 'UNAUTHORIZED';
  const isForbidden = code === 'FORBIDDEN' || code === 'VENDOR_SCOPE_REQUIRED';

  const title = isUnauthorized
    ? 'Sign-In Required'
    : isForbidden
      ? 'You Don’t Have Access to This Page'
      : 'Unable to Open This Page';

  const description = isUnauthorized
    ? 'Your session has expired or you are signed out. Please sign in with Google to continue.'
    : isForbidden
      ? 'Your account does not currently have permission to view this section. Ask an administrator to update your permissions in Team & Access if you need it.'
      : 'You may not have permission to view this section, or a temporary server issue occurred. Try refreshing or return to your dashboard.';

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white px-6 py-12 text-center shadow-xs">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F4EEE1] text-frf-terracotta">
        {isUnauthorized ? (
          <LogIn className="h-5 w-5" />
        ) : isForbidden ? (
          <Lock className="h-5 w-5" />
        ) : (
          <ShieldAlert className="h-5 w-5" />
        )}
      </div>

      <h1 className="mt-4 font-heading text-xl font-bold text-stone-900">{title}</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-stone-600">{description}</p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        {isUnauthorized ? (
          <Link
            href="/login"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <LogIn className="h-4 w-4" />
            Sign In with Google
          </Link>
        ) : (
          <>
            <Link
              href={homeHref}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <ArrowLeft className="h-4 w-4" />
              {homeLabel}
            </Link>
            {!isForbidden && (
              <button
                type="button"
                onClick={reset}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                <RefreshCw className="h-4 w-4" />
                Try Again
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
