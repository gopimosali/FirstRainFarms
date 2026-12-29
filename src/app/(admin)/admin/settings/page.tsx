import {
  Bell,
  CheckCircle2,
  Info,
  Megaphone,
  ShieldCheck,
} from 'lucide-react';
import { AdminUpiSettingsForm } from '@/components/admin/AdminUpiSettingsForm';
import { requirePermission } from '@/lib/auth/guards';
import { isRazorpayConfigured } from '@/lib/checkout/engine';
import { getEnv } from '@/lib/env';
import { resolveEmailProvider } from '@/lib/notifications/mailer';
import { getResolvedOrderManagerPreview } from '@/lib/notifications/outbox-dispatcher';
import {
  getAnnouncementBarSettingsUncached,
  getOrderNotificationSettingsUncached,
  getPaymentSupportSettingsUncached,
  getPlatformComplianceSettingsUncached,
  resolveAvailablePaymentMethods,
} from '@/lib/settings/storefront-settings';
import {
  saveAnnouncementBarSettingsAction,
  saveOrderNotificationSettingsAction,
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
  const [settings, announcementBar, compliance, orderNotifications, params] = await Promise.all([
    getPaymentSupportSettingsUncached(),
    getAnnouncementBarSettingsUncached(),
    getPlatformComplianceSettingsUncached(),
    getOrderNotificationSettingsUncached(),
    searchParams,
  ]);
  const managerPreview = await getResolvedOrderManagerPreview(orderNotifications);
  const emailProvider = resolveEmailProvider(getEnv());
  const razorpayConfigured = isRazorpayConfigured();
  const paymentAvailability = resolveAvailablePaymentMethods({
    settings,
    razorpayConfigured,
  });
  const shiprocketActive = Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">Store Settings</h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          Manage your storefront announcement banner, configurable UPI ID &amp; dynamic QR details,
          and customer support contacts. Updates go live immediately with zero redeploy.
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
          UPI payment &amp; support settings saved.
        </div>
      )}
      {params.saved === 'notifications' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          Order &amp; team email notification preferences saved.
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-frf-forest/65">
              Payment Gateway Mode
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                paymentAvailability.razorpayEnabled
                  ? 'bg-frf-sage/15 text-frf-forest'
                  : 'bg-frf-ochre/20 text-frf-forest'
              }`}
            >
              {paymentAvailability.razorpayEnabled && paymentAvailability.manualUpiEnabled
                ? 'Razorpay + Direct UPI'
                : paymentAvailability.razorpayEnabled
                  ? 'Razorpay Only'
                  : paymentAvailability.manualUpiEnabled
                    ? 'Direct UPI Only'
                    : 'Checkout Paused'}
            </span>
          </div>
          <p className="mt-2 text-xs text-frf-forest/75">
            {paymentAvailability.razorpayEnabled && paymentAvailability.manualUpiEnabled
              ? 'Both Instant Pay (Razorpay) and Direct UPI (QR / UPI ID) are enabled at checkout at the exact same price. Toggle either option below anytime.'
              : paymentAvailability.razorpayEnabled
                ? 'Only Instant Pay (Razorpay) is enabled at checkout. You can also turn on Direct UPI below if you want to offer both.'
                : razorpayConfigured
                  ? 'Razorpay keys are connected, and Direct UPI is currently the only active checkout method. Toggle Instant Pay on below anytime.'
                  : 'Razorpay keys are not connected yet — checkout uses Direct UPI (24h hold + shareable dynamic QR). Toggle either method below once keys are added.'}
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

      {/* Order & Team Email Notifications */}
      <form
        action={saveOrderNotificationSettingsAction}
        className="frf-paper-card space-y-5 rounded-2xl p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
              <Bell className="h-5 w-5 text-frf-terracotta" />
              Order, Payment, Shipping &amp; Delivery Email Alerts
            </h2>
            <p className="mt-1 text-xs text-frf-forest/70">
              Automatically notify customers, internal order managers (based on Admin RBAC
              permissions), and village producers whenever an order is placed, paid, shipped,
              delivered, or refunded.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-bold ${
              emailProvider.provider
                ? 'bg-frf-sage/15 text-frf-forest'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {emailProvider.provider === 'microsoft'
              ? 'Email Active: Microsoft Graph'
              : emailProvider.provider === 'resend'
                ? 'Email Active: Resend'
                : 'Email Provider Not Configured'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-frf-forest/15 bg-white p-3.5 text-xs">
            <input
              type="checkbox"
              name="notify_order_managers"
              defaultChecked={orderNotifications.notify_order_managers}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-terracotta"
            />
            <span>
              <strong className="block text-frf-forest">Auto-notify Order Managers</strong>
              <span className="text-frf-forest/65">
                Email active staff with payment, fulfillment, shipping, or refund permissions.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-frf-forest/15 bg-white p-3.5 text-xs">
            <input
              type="checkbox"
              name="notify_vendors"
              defaultChecked={orderNotifications.notify_vendors}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-terracotta"
            />
            <span>
              <strong className="block text-frf-forest">Notify Village Producers</strong>
              <span className="text-frf-forest/65">
                Send vendor-scoped alerts with only their items when paid &amp; delivered.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-frf-forest/15 bg-white p-3.5 text-xs">
            <input
              type="checkbox"
              name="notify_customer_on_manual_order"
              defaultChecked={orderNotifications.notify_customer_on_manual_order}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-terracotta"
            />
            <span>
              <strong className="block text-frf-forest">Customer UPI Placed Email</strong>
              <span className="text-frf-forest/65">
                Email buyers immediately with UPI details when a Manual UPI order is placed.
              </span>
            </span>
          </label>
        </div>

        <div>
          <label
            htmlFor="settings-extra-manager-emails"
            className="mb-1 block text-xs font-semibold text-frf-forest"
          >
            Additional Order Alert Emails (optional, comma-separated)
          </label>
          <input
            id="settings-extra-manager-emails"
            name="extra_manager_emails"
            type="text"
            defaultValue={orderNotifications.extra_manager_emails.join(', ')}
            placeholder="orders@firstrainfarms.com, dispatch@firstrainfarms.com"
            className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm"
          />
          <p className="mt-1 text-[11px] text-frf-forest/65">
            These addresses receive every order, payment, shipping, delivery, and refund update
            alongside auto-discovered staff and <code className="rounded bg-frf-cream px-1">OPS_ALERT_EMAIL</code>.
          </p>
        </div>

        <div className="rounded-xl border border-frf-forest/12 bg-stone-50/70 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-frf-forest/70">
            Live Resolved Manager Recipients
          </p>
          <dl className="mt-2.5 grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-frf-forest">New Orders &amp; Payment Confirmed</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-frf-forest/75">
                {managerPreview.newOrderAndPayments.length > 0
                  ? managerPreview.newOrderAndPayments.join(', ')
                  : 'None configured'}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-frf-forest">UPI UTR Submitted (Verify Payment)</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-frf-forest/75">
                {managerPreview.utrVerification.length > 0
                  ? managerPreview.utrVerification.join(', ')
                  : 'None configured'}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-frf-forest">Shipped &amp; Delivered Updates</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-frf-forest/75">
                {managerPreview.shippingAndDelivery.length > 0
                  ? managerPreview.shippingAndDelivery.join(', ')
                  : 'None configured'}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-frf-forest">Refund Updates</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-frf-forest/75">
                {managerPreview.refunds.length > 0
                  ? managerPreview.refunds.join(', ')
                  : 'None configured'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <p className="inline-flex items-center gap-1.5 text-xs text-frf-forest/70">
            <Info className="h-4 w-4 text-frf-sage" />
            Emails flush immediately in the background and retry automatically via the 2-minute
            Inngest outbox worker.
          </p>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save Notification Settings
          </button>
        </div>
      </form>

      {/* Configurable Payment Methods, UPI ID, Support Details & Live Dynamic UPI QR Generator */}
      <AdminUpiSettingsForm
        initialSettings={settings}
        razorpayConfigured={razorpayConfigured}
        action={savePaymentSupportSettingsAction}
      />
    </div>
  );
}
