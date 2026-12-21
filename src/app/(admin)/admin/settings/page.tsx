import { CheckCircle2, Info, Landmark, MessageCircle, QrCode } from 'lucide-react';
import { requirePermission } from '@/lib/auth/guards';
import { isRazorpayConfigured } from '@/lib/checkout/engine';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';
import { savePaymentSupportSettingsAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  await requirePermission('vendors:manage');
  const settings = await getPaymentSupportSettings();
  const razorpayActive = isRazorpayConfigured();
  const shiprocketActive = Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">
          Payment, Bank &amp; Support Settings
        </h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          Displayed to customers on the UPI / Bank Transfer checkout confirmation page and Contact
          page. Updates take effect immediately with zero redeploy.
        </p>
      </div>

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
              : 'RAZORPAY_KEY_SECRET is not set yet. Orders automatically hold FEFO stock for 24h and show your UPI ID & bank details below. When you add Razorpay keys later, automated checkout switches on with zero code changes.'}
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
            Delhivery, or Local Rider AWB tracking numbers. Customers see live tracking on{' '}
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
                UPI ID (VPA) *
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
                WhatsApp Support Number (E.164) *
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
            Every update is recorded in the immutable Admin Audit Log.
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
