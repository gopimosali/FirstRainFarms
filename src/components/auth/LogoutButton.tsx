'use client';

import { LogOut } from 'lucide-react';
import { useState } from 'react';

export function LogoutButton({
  redirectTo = '/login',
  variant = 'pill',
  label = 'Log out',
  className = '',
}: {
  redirectTo?: string;
  variant?: 'pill' | 'outline' | 'subtle' | 'icon';
  label?: string;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    if (loading) return;
    setLoading(true);
    try {
      await fetch('/api/auth/sign-out', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
    } catch {
      // Proceed with hard navigation even if network hiccups
    } finally {
      window.location.href = redirectTo;
    }
  }

  const baseStyles =
    variant === 'icon'
      ? 'inline-flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50'
      : variant === 'subtle'
        ? 'inline-flex items-center gap-1.5 text-[11px] font-semibold text-stone-500 transition hover:text-rose-700 disabled:opacity-50'
        : variant === 'outline'
          ? 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 disabled:opacity-50'
          : 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 disabled:opacity-50';

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      title={label}
      aria-label={label}
      className={`${baseStyles} ${className}`.trim()}
    >
      <LogOut className="h-3.5 w-3.5 shrink-0" />
      {variant !== 'icon' && <span>{loading ? 'Signing out…' : label}</span>}
    </button>
  );
}
