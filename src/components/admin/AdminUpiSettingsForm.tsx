'use client';

import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Info,
  MessageCircle,
  QrCode,
} from 'lucide-react';
import { useState } from 'react';
import { DynamicUpiQrGenerator } from '@/components/admin/DynamicUpiQrGenerator';
import { type PaymentSupportSettings, UPI_ID_REGEX } from '@/lib/settings/payment-links';

interface AdminUpiSettingsFormProps {
  initialSettings: PaymentSupportSettings;
  razorpayConfigured: boolean;
  action: (formData: FormData) => void | Promise<void>;
}

export function AdminUpiSettingsForm({
  initialSettings,
  razorpayConfigured,
  action,
}: AdminUpiSettingsFormProps) {
  const [enableManualUpi, setEnableManualUpi] = useState(initialSettings.enable_manual_upi);
  const [enableRazorpay, setEnableRazorpay] = useState(initialSettings.enable_razorpay);
  const [upiId, setUpiId] = useState(initialSettings.upi_id);
  const [payeeName, setPayeeName] = useState(initialSettings.upi_payee_name);
  const [whatsappNumber, setWhatsappNumber] = useState(initialSettings.whatsapp_number);

  const upiLooksInvalid = upiId.trim().length > 0 && !UPI_ID_REGEX.test(upiId.trim());
  const effectiveRazorpayActive = enableRazorpay && razorpayConfigured;
  const noUsablePaymentMethod = !enableManualUpi && !effectiveRazorpayActive;

  return (
    <div id="upi-settings" className="space-y-6">
      <form action={action} className="frf-paper-card space-y-6 rounded-2xl p-6">
        <section className="space-y-4">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
              <CreditCard className="h-5 w-5 text-frf-terracotta" />
              Checkout Payment Methods
            </h2>
            <p className="mt-1 text-xs text-frf-forest/70">
              Enable or disable Direct UPI (QR / UPI ID) and Instant Online Pay (Razorpay)
              independently. When both are active, shoppers can choose either option at checkout at
              the exact same price.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-frf-forest/15 bg-white p-4 text-xs transition hover:border-frf-terracotta/50">
              <input
                type="checkbox"
                name="enable_razorpay"
                checked={enableRazorpay}
                onChange={(e) => setEnableRazorpay(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-forest"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-frf-forest">
                    Instant Pay (Razorpay — UPI / Cards)
                  </strong>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      razorpayConfigured
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {razorpayConfigured ? 'Keys Connected' : 'Keys Not Set'}
                  </span>
                </span>
                <span className="mt-1 block leading-relaxed text-frf-forest/70">
                  1-tap GPay, PhonePe, Paytm, Cards &amp; Netbanking with automatic confirmation.
                  {!razorpayConfigured &&
                    ' Add NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in env vars to activate.'}
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-frf-forest/15 bg-white p-4 text-xs transition hover:border-frf-terracotta/50">
              <input
                type="checkbox"
                name="enable_manual_upi"
                checked={enableManualUpi}
                onChange={(e) => setEnableManualUpi(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-forest"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-frf-forest">
                    Direct UPI Transfer (QR / UPI ID)
                  </strong>
                  <span className="rounded-full bg-frf-cream px-2 py-0.5 text-[10px] font-bold text-frf-forest">
                    24h Stock Hold
                  </span>
                </span>
                <span className="mt-1 block leading-relaxed text-frf-forest/70">
                  Customers tap GPay, PhonePe, Paytm, BHIM, or scan the dynamic QR and tap &ldquo;I
                  Have Paid&rdquo; — our team verifies directly in the UPI app.
                </span>
              </span>
            </label>
          </div>

          {noUsablePaymentMethod && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
              <span>
                Keep at least one active payment method enabled.{' '}
                {!razorpayConfigured && enableRazorpay
                  ? 'Razorpay API keys are not connected yet, so Direct UPI must stay enabled until keys are added.'
                  : 'Enable Direct UPI or Razorpay before saving.'}
              </span>
            </div>
          )}
        </section>

        <section className="space-y-4 border-t border-frf-forest/10 pt-6">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
              <QrCode className="h-5 w-5 text-frf-terracotta" />
              UPI Payment Details
            </h2>
            <p className="mt-1 text-xs text-frf-forest/70">
              Used automatically to generate dynamic UPI QR codes with the exact order amount on
              checkout confirmation and in your custom-amount QR generator below.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-upi-id"
                className="mb-1 block text-xs font-semibold text-frf-forest"
              >
                UPI ID *
              </label>
              <input
                id="settings-upi-id"
                name="upi_id"
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. firstrainfarms@okhdfcbank"
                className={`h-11 w-full rounded-xl border bg-white px-3 font-mono text-sm focus:outline-none ${
                  upiLooksInvalid
                    ? 'border-rose-400 focus:border-rose-500'
                    : 'border-frf-forest/20 focus:border-frf-terracotta'
                }`}
              />
              {upiLooksInvalid ? (
                <p className="mt-1 text-[11px] font-medium text-rose-700">
                  Format should look like name@bankhandle (e.g. firstrainfarms@okhdfcbank).
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-frf-forest/60">
                  Works with GPay, PhonePe, Paytm, BHIM, and merchant UPI IDs.
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="settings-upi-payee"
                className="mb-1 block text-xs font-semibold text-frf-forest"
              >
                UPI Payee Name *
              </label>
              <input
                id="settings-upi-payee"
                name="upi_payee_name"
                type="text"
                required
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder="First Rain Farms"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm focus:border-frf-terracotta focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-frf-forest/60">
                Displayed as the recipient name inside the customer&apos;s UPI app.
              </p>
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
              <label
                htmlFor="settings-whatsapp"
                className="mb-1 block text-xs font-semibold text-frf-forest"
              >
                WhatsApp Support Number (with country code) *
              </label>
              <input
                id="settings-whatsapp"
                name="whatsapp_number"
                type="tel"
                required
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+919876543210"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 font-mono text-sm focus:border-frf-terracotta focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="settings-support-email"
                className="mb-1 block text-xs font-semibold text-frf-forest"
              >
                Support Email *
              </label>
              <input
                id="settings-support-email"
                name="support_email"
                type="email"
                required
                defaultValue={initialSettings.support_email}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm focus:border-frf-terracotta focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="settings-payment-note"
                className="mb-1 block text-xs font-semibold text-frf-forest"
              >
                Payment Instruction Note
              </label>
              <input
                id="settings-payment-note"
                name="payment_note"
                type="text"
                maxLength={250}
                defaultValue={initialSettings.payment_note}
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm focus:border-frf-terracotta focus:outline-none"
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
            disabled={upiLooksInvalid || noUsablePaymentMethod}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save Payment &amp; Support Settings
          </button>
        </div>
      </form>

      {/* Live Dynamic UPI QR Generator synced with the UPI ID above */}
      <DynamicUpiQrGenerator
        configuredUpiId={upiId}
        configuredPayeeName={payeeName}
        compactHeading
      />
    </div>
  );
}
