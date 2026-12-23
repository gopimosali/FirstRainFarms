import {
  CheckCircle2,
  Info,
  Landmark,
  Megaphone,
  MessageCircle,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { requirePermission } from '@/lib/auth/guards';
import { isRazorpayConfigured } from '@/lib/checkout/engine';
import {
  getAnnouncementBarSettingsUncached,
  getPaymentSupportSettings,
  getPlatformComplianceSettingsUncached,
} from '@/lib/settings/storefront-settings';
import {
  saveAnnouncementBarSettingsAction,
  savePaymentSupportSettingsAction,
  savePlatformComplianceSettingsAction,
} from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requirePermission('settings:manage');
  const [settings, announcementBar, compliance, params] = await Promise.all([
    getPaymentSupportSettings(),
    getAnnouncementBarSettingsUncached(),
    getPlatformComplianceSettingsUncached(),
    searchParams,
  ]);
  const razorpayActive = isRazorpayConfigured();
  const shiprocketActive = Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">Store Settings</h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          Manage your storefront announcement banner, UPI / Bank Transfer details, and customer
          support contacts. Updates go live immediately with zero redeploy.
        </p>
      </div>

      {params.saved === 'announcement' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          Storefront announcement bar updated and published live.
        </div>
      )}
      {params.saved === 'compliance' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          First Rain Farms FSSAI compliance details saved and published.
        </div>
      )}
      {params.saved === 'payment' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          Payment, bank &amp; support settings saved.
        </div>
      )}
      {params.error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
          Could not save settings: {params.error}
        </div>
      )}

      {/* Storefront Top Announcement Bar */}
      <form
        action={saveAnnouncementBarSettingsAction}
        className="frf-paper-card space-y-5 rounded-2xl p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
              <Megaphone className="h-5 w-5 text-frf-terracotta" />
              Storefront Announcement Bar
            </h2>
            <p className="mt-1 text-xs text-frf-forest/70">
              Slim top strip shown across every storefront page (shipping thresholds, dispatch days,
              or seasonal harvest alerts).
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-frf-forest/15 bg-white px-3.5 py-2 text-xs font-semibold text-frf-forest">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={announcementBar.enabled}
              className="h-4 w-4 rounded border-frf-forest/30 accent-frf-terracotta"
            />
            Show on storefront
          </label>
        </div>

        {/* Live Storefront Preview */}
        <div className="overflow-hidden rounded-xl border border-frf-forest/12">
          <div className="bg-stone-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            Current Live Preview
          </div>
          {announcementBar.enabled ? (
            <div className="border-t border-frf-forest/8 bg-frf-cream/80 px-4 py-2 text-center text-xs font-medium text-frf-forest/90">
              {announcementBar.text}
              {announcementBar.link_url ? (
                <span className="ml-2 font-mono text-[10px] text-frf-terracotta">
                  → {announcementBar.link_url}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="border-t border-stone-200 bg-white px-4 py-2 text-center text-xs italic text-stone-400">
              Hidden on storefront
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-frf-forest">
              Announcement Text *
            </label>
            <input
              name="text"
              type="text"
              required
              maxLength={220}
              defaultValue={announcementBar.text}
              placeholder="Free India delivery above ₹999 · QR-traced fresh batches · Worldwide dispatch every Friday"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-frf-forest">
              Optional Link URL
            </label>
            <input
              name="link_url"
              type="text"
              maxLength={200}
              defaultValue={announcementBar.link_url}
              placeholder="/shop or /seasonal (optional)"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <p className="inline-flex items-center gap-1.5 text-xs text-frf-forest/70">
            <Info className="h-4 w-4 text-frf-sage" />
            Use <code className="rounded bg-frf-cream px-1">·</code> to separate short highlights.
            Leave Link URL blank for non-clickable text.
          </p>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save Announcement Bar
          </button>
        </div>
      </form>

      {/* First Rain Farms Platform FSSAI License */}
      <form
        action={savePlatformComplianceSettingsAction}
        className="frf-paper-card space-y-5 rounded-2xl p-6"
      >
        <div>
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
            <ShieldCheck className="h-5 w-5 text-frf-terracotta" />
            Food Safety &amp; FSSAI License (First Rain Farms)
          </h2>
          <p className="mt-1 text-xs text-frf-forest/70">
            First Rain Farms holds the FSSAI license across our catalog; village farmers and
            producer groups do not need their own license. Once saved here, your license number
            appears automatically on product pages and QR batch certificates.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-frf-forest">
              Registered Business Name *
            </label>
            <input
              name="legal_name"
              type="text"
              required
              defaultValue={compliance.legal_name}
              placeholder="First Rain Farms"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-frf-forest">
              FRF FSSAI License Number
            </label>
            <input
              name="fssai_license_no"
              type="text"
              maxLength={30}
              defaultValue={compliance.fssai_license_no}
              placeholder="14-digit FSSAI number (leave blank if pending)"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-frf-forest">
              FSSAI Valid Until
            </label>
            <input
              name="fssai_expires_at"
              type="date"
              defaultValue={compliance.fssai_expires_at}
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <p className="inline-flex items-center gap-1.5 text-xs text-frf-forest/70">
            <Info className="h-4 w-4 text-frf-sage" />
            If left blank, the FSSAI line stays hidden on the storefront until you enter your real
            license.
          </p>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save FSSAI Settings
          </button>
        </div>
      </form>

      {/* Mode Status Banner */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-frf-forest/15 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-frf-forest/65">
              Payment Gateway Mode
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                razorpayActive
                  ? 'bg-frf-sage/15 text-frf-forest'
                  : 'bg-frf-ochre/20 text-frf-forest'
              }`}
            >
              {razorpayActive ? 'Razorpay Automated' : 'Manual UPI / Bank Transfer'}
            </span>
          </div>
          <p className="mt-2 text-xs text-frf-forest/75">
            {razorpayActive
              ? 'RAZORPAY_KEY_SECRET is set. Online checkout routes through Razorpay automatically.'
              : 'Online payment gateway (Razorpay) is not connected yet. Orders automatically reserve stock for 24 hours and show your UPI & bank details below. Connecting Razorpay later turns on instant online checkout automatically.'}
          </p>
        </div>

        <div className="rounded-2xl border border-frf-forest/15 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-frf-forest/65">
              Shipping Dispatch Mode
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                shiprocketActive
                  ? 'bg-frf-sage/15 text-frf-forest'
                  : 'bg-frf-ochre/20 text-frf-forest'
              }`}
            >
              {shiprocketActive ? 'Shiprocket + Manual Available' : 'Manual Courier Dispatch'}
            </span>
          </div>
          <p className="mt-2 text-xs text-frf-forest/75">
            Use &ldquo;Ship Manually&rdquo; in Admin Orders to enter India Post, DTDC, Blue Dart,
            Delhivery, or Local Rider tracking numbers. Customers see live tracking on{' '}
            <code className="rounded bg-frf-cream px-1">/track</code> immediately.
          </p>
        </div>
      </div>

      {/* Settings Form */}
      <form
        action={savePaymentSupportSettingsAction}
        className="frf-paper-card space-y-6 rounded-2xl p-6"
      >
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
            <QrCode className="h-5 w-5 text-frf-terracotta" />
            UPI Payment Details
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                UPI ID *
              </label>
              <input
                name="upi_id"
                type="text"
                required
                defaultValue={settings.upi_id}
                placeholder="e.g. firstrainfarms@okhdfcbank"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                UPI Payee Name *
              </label>
              <input
                name="upi_payee_name"
                type="text"
                required
                defaultValue={settings.upi_payee_name}
                placeholder="First Rain Farms"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4 border-t border-frf-forest/10 pt-6">
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
            <Landmark className="h-5 w-5 text-frf-terracotta" />
            Bank Transfer Details (IMPS / NEFT / RTGS)
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                Account Holder Name *
              </label>
              <input
                name="bank_account_name"
                type="text"
                required
                defaultValue={settings.bank_account_name}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                Account Number
              </label>
              <input
                name="bank_account_number"
                type="text"
                defaultValue={settings.bank_account_number}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">IFSC Code</label>
              <input
                name="bank_ifsc"
                type="text"
                defaultValue={settings.bank_ifsc}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">Bank Name</label>
              <input
                name="bank_name"
                type="text"
                defaultValue={settings.bank_name}
                placeholder="e.g. HDFC Bank / SBI"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4 border-t border-frf-forest/10 pt-6">
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
            <MessageCircle className="h-5 w-5 text-frf-terracotta" />
            Customer Support &amp; WhatsApp
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                WhatsApp Support Number (with country code) *
              </label>
              <input
                name="whatsapp_number"
                type="tel"
                required
                defaultValue={settings.whatsapp_number}
                placeholder="+919876543210"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                Support Email *
              </label>
              <input
                name="support_email"
                type="email"
                required
                defaultValue={settings.support_email}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-frf-forest">
                Payment Instruction Note
              </label>
              <input
                name="payment_note"
                type="text"
                maxLength={250}
                defaultValue={settings.payment_note}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm"
              />
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <p className="inline-flex items-center gap-1.5 text-xs text-frf-forest/70">
            <Info className="h-4 w-4 text-frf-sage" />
            All changes are automatically saved in the Activity Log.
          </p>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save Payment &amp; Support Settings
          </button>
        </div>
      </form>
    </div>
  );
}
