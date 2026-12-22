import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { checkSlidingLimit, verifyTurnstileToken } from '@/lib/security/rate-limit';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

const TOPIC_LABELS: Record<string, string> = {
  order_help: 'Order & Delivery Help',
  product_question: 'Product or Harvest Question',
  bulk_gifting: 'Festival & Family Gifting',
  village_partner: 'Introduce a Village Farmer / Maker',
  international_shipping: 'Worldwide Friday Shipping',
  general: 'General Question',
};

const contactSchema = z
  .object({
    topic: z.enum([
      'order_help',
      'product_question',
      'bulk_gifting',
      'village_partner',
      'international_shipping',
      'general',
    ]),
    name: z.string().trim().min(2, 'Please enter your name.').max(100),
    email: z
      .string()
      .trim()
      .email('Please enter a valid email address.')
      .max(160)
      .optional()
      .or(z.literal('')),
    phone: z
      .string()
      .trim()
      .max(24, 'Phone number is too long.')
      .optional()
      .or(z.literal('')),
    order_number: z.string().trim().max(40).optional().or(z.literal('')),
    message: z
      .string()
      .trim()
      .min(10, 'Please write a short message (at least 10 characters).')
      .max(2000, 'Please keep your message under 2,000 characters.'),
    turnstile_token: z.string().nullable().optional(),
    /** Hidden honeypot field — real visitors leave this blank */
    website: z.string().max(200).optional().or(z.literal('')),
  })
  .refine((data) => Boolean(data.email?.trim() || data.phone?.trim()), {
    message: 'Please share either a phone/WhatsApp number or an email address so we can reply.',
    path: ['phone'],
  });

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Please check the form fields.';
    return NextResponse.json({ ok: false, error: firstIssue }, { status: 400 });
  }

  // Silently accept honeypot bot submissions without touching DB or email quota
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json({
      ok: true,
      reference_code: `MSG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    });
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'contact:ip',
    identifier: ip,
    requests: 5,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: rl.unavailable
          ? 'Our contact form is temporarily busy. Please message us directly on WhatsApp.'
          : 'You have sent several messages recently. Please wait a few minutes or reach us on WhatsApp.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const turnstile = await verifyTurnstileToken({
    token: parsed.data.turnstile_token,
    remoteIp: ip !== 'unknown' ? ip : undefined,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { ok: false, error: 'Please complete the quick security check and try again.' },
      { status: 400 },
    );
  }

  const inquiryId = crypto.randomUUID();
  const referenceCode = `MSG-${inquiryId.slice(0, 6).toUpperCase()}`;
  const topicLabel = TOPIC_LABELS[parsed.data.topic] ?? 'General Question';
  const emailClean = parsed.data.email?.trim() || null;
  const phoneClean = parsed.data.phone?.trim() || null;
  const orderClean = parsed.data.order_number?.trim() || null;

  try {
    const [settings, db] = await Promise.all([getPaymentSupportSettings(), Promise.resolve(getDb())]);

    // Persist inquiry in append-only audit_logs so no customer message is ever lost
    await db.insert(schema.auditLogs).values({
      actorUserId: null,
      action: 'PUBLIC_CONTACT_SUBMITTED',
      entityType: 'CONTACT_INQUIRY',
      entityId: inquiryId,
      afterJson: {
        reference_code: referenceCode,
        topic: parsed.data.topic,
        topic_label: topicLabel,
        name: parsed.data.name,
        email: emailClean,
        phone: phoneClean,
        order_number: orderClean,
        message: parsed.data.message,
      },
      ipAddress: ip.slice(0, 64),
    });

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1E3F32; line-height: 1.6; max-width: 600px;">
        <p style="font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #A65A38; font-weight: 700; margin: 0 0 8px;">
          First Rain Farms · Website Message (${escapeHtml(referenceCode)})
        </p>
        <h2 style="margin: 0 0 16px; font-size: 20px;">${escapeHtml(topicLabel)}</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #555; width: 130px;"><strong>From:</strong></td><td style="padding: 6px 0;">${escapeHtml(parsed.data.name)}</td></tr>
          ${phoneClean ? `<tr><td style="padding: 6px 0; color: #555;"><strong>Phone / WA:</strong></td><td style="padding: 6px 0;">${escapeHtml(phoneClean)}</td></tr>` : ''}
          ${emailClean ? `<tr><td style="padding: 6px 0; color: #555;"><strong>Email:</strong></td><td style="padding: 6px 0;">${escapeHtml(emailClean)}</td></tr>` : ''}
          ${orderClean ? `<tr><td style="padding: 6px 0; color: #555;"><strong>Order #:</strong></td><td style="padding: 6px 0;">${escapeHtml(orderClean)}</td></tr>` : ''}
        </table>
        <div style="background: #FAF8F3; border: 1px solid #E5DFD2; border-radius: 12px; padding: 16px; white-space: pre-wrap; font-size: 14px;">${escapeHtml(parsed.data.message)}</div>
      </div>
    `;

    await sendGuardedTransactionalEmail({
      to: settings.support_email,
      emailIsSynthetic: false,
      subject: `[${referenceCode}] ${topicLabel} — ${parsed.data.name}`,
      html,
      templateKey: 'public_contact_inquiry',
      referenceType: 'CONTACT_INQUIRY',
      referenceId: inquiryId,
    });

    return NextResponse.json({
      ok: true,
      reference_code: referenceCode,
    });
  } catch (err) {
    console.error('[api/contact] failed to process inquiry:', err);
    return NextResponse.json(
      {
        ok: false,
        error: 'We could not send your message right now. Please reach us directly on WhatsApp or email.',
      },
      { status: 500 },
    );
  }
}
