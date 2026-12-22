'use client';

import { ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function StepUpVerifyBanner({ returnPath }: { returnPath: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleVerify() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/step-up', {
        method: 'POST',
        credentials: 'include',
      });
      const json = (await res.json()) as { ok?: boolean; code?: string; error?: string };
      if (res.ok && json.ok) {
        setStatusMsg('Verified! You can now save your changes.');
        router.replace(returnPath);
        router.refresh();
        return;
      }
      if (json.code === 'REAUTH_REQUIRED') {
        window.location.href = `/login?next=${encodeURIComponent(returnPath)}`;
        return;
      }
      setStatusMsg(json.error ?? 'Verification failed. Please sign in with Google again.');
    } catch {
      setStatusMsg('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">Quick security check required</p>
          <p className="text-[11px] text-amber-900/80">
            {statusMsg ??
              'Because this changes team access, please confirm your Google sign-in before saving.'}
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleVerify}
        className="h-8 shrink-0 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
      >
        {busy ? 'Checking…' : 'Verify & Continue'}
      </button>
    </div>
  );
}
