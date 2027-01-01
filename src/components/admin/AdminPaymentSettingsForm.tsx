'use client';

import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Info,
  MessageCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { PaymentSupportSettings } from '@/lib/settings/payment-links';

interface AdminPaymentSettingsFormProps {
  initialSettings: PaymentSupportSettings;
  razorpayConfigured: boolean;
  action: (formData: FormData) => void | Promise<void>;
}

export function AdminPaymentSettingsForm({
  initialSettings,
  razorpayConfigured,
  action,
}: AdminPaymentSettingsFormProps) {
  const [enableRazorpay, setEnableRazorpay] = useState(initialSettings.enable_razorpay);
  const [whatsappNumber, setWhatsappNumber] = useState(initialSettings.whatsapp_number);

  const effectiveRazorpayActive = enableRazorpay && razorpayConfigured;

  return (
    <div id="payment-settings" className="space-y-6">
      <form action={action} className="frf-paper-card space-y-6 rounded-2xl p-6">
        <section className="space-y-4">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
              <CreditCard className="h-5 w-5 text-frf-terracotta" />
              Online Checkout Payments (Razorpay)
            </h2>
            <p className="mt-1 text-xs text-frf-forest/70">
              All prepaid storefront orders are processed securely through Razorpay (UPI, Cards, and
              Netbanking) with automatic webhook confirmation and instant GST invoice generation.
            </p>
          </div>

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
                  Accept Prepaid Payments via Razorpay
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
                Supports GPay, PhonePe, Paytm, BHIM UPI, Credit/Debit Cards, and Netbanking. Uncheck
                to temporarily pause new online checkout orders.
                {!razorpayConfigured &&
                  ' Add NEXT_PUBLIC_RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in environment variables to activate.'}
              </span>
            </span>
          </label>

          {!effectiveRazorpayActive && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {!razorpayConfigured
                  ? 'Razorpay API keys are not connected yet — storefront checkout is paused until keys are configured.'
                  : 'Razorpay checkout is toggled off — shoppers will see a checkout paused notice until re-enabled.'}
              </span>
            </div>
          )}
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
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <p className="inline-flex items-center gap-1.5 text-xs text-frf-forest/70">
            <Info className="h-4 w-4 text-frf-sage" />
            All changes are automatically saved in the Activity Log.
          </p>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
          >
            <CheckCircle2 className="h-4 w-4" />
            Save Payment &amp; Support Settings
          </button>
        </div>
      </form>
    </div>
  );
}
