'use client';

import { CheckCircle2, Info, MessageCircle, QrCode } from 'lucide-react';
import { useState } from 'react';
import { DynamicUpiQrGenerator } from '@/components/admin/DynamicUpiQrGenerator';
import { type PaymentSupportSettings, UPI_ID_REGEX } from '@/lib/settings/payment-links';

interface AdminUpiSettingsFormProps {
  initialSettings: PaymentSupportSettings;
  action: (formData: FormData) => void | Promise<void>;
}

export function AdminUpiSettingsForm({ initialSettings, action }: AdminUpiSettingsFormProps) {
  const [upiId, setUpiId] = useState(initialSettings.upi_id);
  const [payeeName, setPayeeName] = useState(initialSettings.upi_payee_name);
  const [whatsappNumber, setWhatsappNumber] = useState(initialSettings.whatsapp_number);

  const upiLooksInvalid = upiId.trim().length > 0 && !UPI_ID_REGEX.test(upiId.trim());

  return (
    <div id="upi-settings" className="space-y-6">
      <form action={action} className="frf-paper-card space-y-6 rounded-2xl p-6">
        <section className="space-y-4">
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
            disabled={upiLooksInvalid}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save UPI &amp; Support Settings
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
