'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  Phone,
  Save,
  ShieldAlert,
  User,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { SavedAddressesManager } from '@/components/store/saved-addresses-manager';
import type { SavedAddressDto } from '@/lib/account/addresses';

export interface AccountProfileInitialData {
  name: string;
  email: string | null;
  emailVerified: boolean;
  phoneE164: string | null;
  phoneVerified: boolean;
  marketingOptIn: boolean;
  createdAtIso: string;
  canCloseAccount: boolean;
  supportEmail: string;
  savedAddresses: SavedAddressDto[];
}

export function AccountProfileWorkspace({ initial }: { initial: AccountProfileInitialData }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phoneE164 ?? '');
  const [marketingOptIn, setMarketingOptIn] = useState(initial.marketingOptIn);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [showClosePanel, setShowClosePanel] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);
    setSaving(true);

    try {
      const res = await fetch('/api/account/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() ? phone.trim() : null,
          marketing_opt_in: marketingOptIn,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        profile?: {
          name: string;
          phone_e164: string | null;
          marketing_opt_in: boolean;
        };
      };

      if (!res.ok || !data.ok) {
        setSaveError(data.error ?? 'Could not save your profile right now. Please try again.');
        return;
      }

      if (data.profile) {
        setName(data.profile.name);
        setPhone(data.profile.phone_e164 ?? '');
        setMarketingOptIn(data.profile.marketing_opt_in);
      }
      setSaveMessage('Your profile has been updated.');
      router.refresh();
    } catch {
      setSaveError('Network error saving profile. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCloseAccount(e: FormEvent) {
    e.preventDefault();
    setCloseError(null);
    if (confirmText.trim().toUpperCase() !== 'CLOSE') {
      setCloseError('Please type CLOSE to confirm closing your account.');
      return;
    }

    setClosing(true);
    try {
      const res = await fetch('/api/account/close', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirm: confirmText.trim().toUpperCase(),
          reason: closeReason.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setCloseError(data.error ?? 'Could not close your account right now. Please try again.');
        return;
      }
      // Intentional full navigation so cleared HttpOnly session cookies flush RSC caches immediately
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/login?notice=account_closed');
    } catch {
      setCloseError('Network error closing your account. Please try again.');
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="mt-8 space-y-6">
      {/* Update Profile Form */}
      <section className="frf-paper-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
              <User className="h-4 w-4" />
              Personal Details
            </p>
            <h2 className="mt-1 font-heading text-xl font-bold text-frf-forest">
              Update Profile
            </h2>
            <p className="mt-1 text-xs text-frf-forest/70">
              Keep your name and contact details current for order updates and invoices.
            </p>
          </div>
          <span className="rounded-full bg-frf-cream px-3 py-1 text-[11px] font-semibold text-frf-forest/75">
            Member since {initial.createdAtIso.slice(0, 10)}
          </span>
        </div>

        {saveMessage && (
          <div
            role="status"
            className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{saveMessage}</span>
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
          >
            {saveError}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-name"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
              />
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                Mobile Number {!initial.email && <span className="text-frf-terracotta">*</span>}
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="profile-phone"
                  type="tel"
                  inputMode="tel"
                  required={!initial.email}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="h-12 w-full rounded-xl border border-stone-300 bg-white pl-10 pr-3.5 text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                />
              </div>
              <p className="mt-1 text-[11px] text-frf-forest/60">
                10-digit Indian mobile (auto-formatted with +91) or international number with + country code.
              </p>
            </div>
          </div>

          {/* Read-only verified login email */}
          <div className="rounded-2xl border border-frf-forest/12 bg-frf-cream/45 px-4 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-frf-terracotta" />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/65">
                    Sign-In Email
                  </p>
                  <p className="text-sm font-semibold text-frf-forest">
                    {initial.email ?? 'Signed in with Mobile OTP (no email linked)'}
                  </p>
                </div>
              </div>
              {initial.emailVerified && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                  Verified
                </span>
              )}
            </div>
          </div>

          {/* Marketing preference */}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-frf-forest/12 bg-white px-4 py-3.5">
            <input
              type="checkbox"
              checked={marketingOptIn}
              onChange={(e) => setMarketingOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-frf-forest"
            />
            <span className="text-xs leading-relaxed text-frf-forest/80">
              <strong className="block font-semibold text-frf-forest">
                Seasonal harvest &amp; village batch alerts
              </strong>
              Receive occasional updates when fresh seasonal harvests (mangoes, new-press oils,
              festival pickles) open for order.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={saving || name.trim().length < 2}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream transition hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving changes…' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Saved Delivery Addresses */}
      <SavedAddressesManager
        initialAddresses={initial.savedAddresses}
        defaultRecipientName={name}
        defaultPhone={phone}
      />

      {/* Session / Log Out */}
      <section className="frf-paper-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
        <div>
          <h2 className="font-heading text-lg font-bold text-frf-forest">Current Session</h2>
          <p className="mt-1 text-xs text-frf-forest/70">
            Sign out of First Rain Farms on this browser. You can sign back in anytime with Email
            OTP, Mobile OTP, or Google.
          </p>
        </div>
        <LogoutButton variant="outline" label="Log out" redirectTo="/login" />
      </section>

      {/* Close Account (Danger Zone) */}
      <section className="rounded-3xl border border-rose-200 bg-rose-50/45 p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-lg font-bold text-rose-950">Close Account</h2>
            <p className="mt-1 text-xs leading-relaxed text-rose-900/80">
              Closing your account immediately signs you out of all devices, stops marketing
              messages, and blocks future sign-ins. Statutory GST invoices and past order records
              are retained securely as required by Indian tax law.
            </p>

            {!initial.canCloseAccount ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  This account has active staff or village producer permissions and cannot be
                  self-closed. Please contact an administrator at{' '}
                  <a
                    href={`mailto:${initial.supportEmail}`}
                    className="font-semibold underline hover:text-frf-terracotta"
                  >
                    {initial.supportEmail}
                  </a>
                  .
                </span>
              </div>
            ) : !showClosePanel ? (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowClosePanel(true);
                    setCloseError(null);
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-rose-300 bg-white px-4 text-xs font-semibold text-rose-800 transition hover:bg-rose-600 hover:text-white"
                >
                  Close My Account…
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleCloseAccount}
                className="mt-5 space-y-4 rounded-2xl border border-rose-200 bg-white p-5"
              >
                {closeError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
                  >
                    {closeError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="close-reason"
                    className="mb-1.5 block text-xs font-semibold text-stone-800"
                  >
                    Reason for closing (optional)
                  </label>
                  <input
                    id="close-reason"
                    type="text"
                    maxLength={300}
                    value={closeReason}
                    onChange={(e) => setCloseReason(e.target.value)}
                    placeholder="Help us improve First Rain Farms"
                    className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200"
                  />
                </div>

                <div>
                  <label
                    htmlFor="close-confirm"
                    className="mb-1.5 block text-xs font-semibold text-stone-800"
                  >
                    Type <span className="font-mono font-bold text-rose-700">CLOSE</span> to confirm
                  </label>
                  <input
                    id="close-confirm"
                    type="text"
                    required
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="CLOSE"
                    className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 font-mono text-sm uppercase tracking-wider text-stone-900 placeholder:text-stone-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={closing || confirmText.trim().toUpperCase() !== 'CLOSE'}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-700 px-5 text-xs font-semibold text-white transition hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {closing ? 'Closing account…' : 'Permanently Close Account'}
                  </button>
                  <button
                    type="button"
                    disabled={closing}
                    onClick={() => {
                      setShowClosePanel(false);
                      setConfirmText('');
                      setCloseReason('');
                      setCloseError(null);
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
