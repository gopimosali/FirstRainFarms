import { Resend } from 'resend';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';

/**
 * Sends a transactional email via Resend ONLY after verifying `isDeliverableEmail()`
 * so Better Auth phone-only synthetic emails never bounce (AGENTS.md Invariant #2).
 */
export async function sendGuardedTransactionalEmail(input: {
  to: string | null | undefined;
  emailIsSynthetic?: boolean;
  subject: string;
  html: string;
  templateKey: string;
  referenceType?: string;
  referenceId?: string;
}): Promise<{ sent: boolean; skipped?: string; providerMsgId?: string | null }> {
  if (!isDeliverableEmail(input.to, input.emailIsSynthetic ?? false)) {
    return { sent: false, skipped: 'SYNTHETIC_OR_MISSING_EMAIL' };
  }

  const env = getEnv();
  const db = getDb();

  if (!env.RESEND_API_KEY) {
    await db.insert(schema.notificationLogs).values({
      channel: 'EMAIL',
      templateKey: input.templateKey,
      recipient: input.to,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      status: 'QUEUED',
      errorMessage: 'RESEND_API_KEY not configured',
    });
    return { sent: false, skipped: 'RESEND_NOT_CONFIGURED' };
  }

  const resend = new Resend(env.RESEND_API_KEY);
  try {
    const res = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL ?? 'First Rain Farms <orders@firstrainfarms.com>',
      to: input.to,
      subject: input.subject,
      html: input.html,
    });

    const msgId = res.data?.id ?? null;
    await db.insert(schema.notificationLogs).values({
      channel: 'EMAIL',
      templateKey: input.templateKey,
      recipient: input.to,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      providerMsgId: msgId,
      status: res.error ? 'FAILED' : 'SENT',
      errorMessage: res.error ? res.error.message : null,
    });

    return { sent: !res.error, providerMsgId: msgId };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'RESEND_ERROR';
    await db.insert(schema.notificationLogs).values({
      channel: 'EMAIL',
      templateKey: input.templateKey,
      recipient: input.to,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      status: 'FAILED',
      errorMessage: errMsg,
    });
    return { sent: false };
  }
}
