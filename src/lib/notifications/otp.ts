import { getEnv, isProdRuntime } from '@/lib/env';

export interface OtpDispatchResult {
  channel: 'WHATSAPP' | 'SMS' | 'DEV_LOG';
  providerMsgId: string | null;
}

/**
 * Dispatches 6-digit Indian mobile OTPs via:
 * 1. Meta WhatsApp Cloud API (Authentication template) — primary, lowest cost
 * 2. MSG91 Transactional SMS — automatic fallback if WhatsApp fails/unavailable
 * 3. Explicit AUTH_DEV_OTP_LOG=1 opt-in for local dev ONLY (never raw NODE_ENV)
 */
export async function dispatchPhoneOtp(input: {
  phoneE164: string;
  code: string;
}): Promise<OtpDispatchResult> {
  const env = getEnv();
  const digits = input.phoneE164.replace(/^\+/, '');

  // 1. Primary: Meta WhatsApp Cloud API Authentication template
  if (env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN) {
    try {
      const waRes = await fetch(
        `https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: digits,
            type: 'template',
            template: {
              name: 'frf_login_otp',
              language: { code: 'en' },
              components: [
                {
                  type: 'body',
                  parameters: [{ type: 'text', text: input.code }],
                },
                {
                  type: 'button',
                  sub_type: 'url',
                  index: '0',
                  parameters: [{ type: 'text', text: input.code }],
                },
              ],
            },
          }),
          signal: AbortSignal.timeout(6000),
        },
      );

      if (waRes.ok) {
        const data = (await waRes.json()) as { messages?: Array<{ id?: string }> };
        return {
          channel: 'WHATSAPP',
          providerMsgId: data.messages?.[0]?.id ?? null,
        };
      }
    } catch {
      // Fall through cleanly to MSG91 SMS fallback
    }
  }

  // 2. Fallback: MSG91 SMS OTP API
  if (env.MSG91_AUTH_KEY && env.MSG91_OTP_TEMPLATE_ID) {
    const smsRes = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        authkey: env.MSG91_AUTH_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: env.MSG91_OTP_TEMPLATE_ID,
        mobile: digits,
        otp: input.code,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (smsRes.ok) {
      const data = (await smsRes.json()) as { request_id?: string };
      return {
        channel: 'SMS',
        providerMsgId: data.request_id ?? null,
      };
    }
  }

  // 3. Explicit dev-only opt-in (never leaks OTPs in preview/staging/production)
  if (!isProdRuntime() && env.AUTH_DEV_OTP_LOG === '1') {
    console.info(`[AUTH_DEV_OTP_LOG] ${input.phoneE164}: ${input.code}`);
    return { channel: 'DEV_LOG', providerMsgId: 'dev-log' };
  }

  throw new Error('OTP_PROVIDER_NOT_CONFIGURED');
}
