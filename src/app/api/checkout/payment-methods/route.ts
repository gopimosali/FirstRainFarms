import { NextResponse } from 'next/server';
import { isRazorpayConfigured } from '@/lib/checkout/engine';
import {
  getPaymentSupportSettings,
  resolveAvailablePaymentMethods,
} from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

/**
 * Returns non-sensitive live checkout payment method availability
 * (`RAZORPAY` and/or `MANUAL_UPI`) based on Admin Store Settings toggles
 * and whether Razorpay API keys are configured.
 */
export async function GET() {
  const settings = await getPaymentSupportSettings();
  const availability = resolveAvailablePaymentMethods({
    settings,
    razorpayConfigured: isRazorpayConfigured(),
  });

  return NextResponse.json(
    {
      ok: true,
      methods: availability.methods,
      default_method: availability.defaultMethod,
      razorpay_enabled: availability.razorpayEnabled,
      manual_upi_enabled: availability.manualUpiEnabled,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
