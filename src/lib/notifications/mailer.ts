import { Resend } from 'resend';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getDb, schema } from '@/lib/db';
import { type AppEnv, getEnv } from '@/lib/env';
import {
  type MicrosoftMailAttachment,
  sendMicrosoftGraphMail,
} from '@/lib/notifications/microsoft-mail';

export type ActiveEmailProvider = 'microsoft' | 'resend';

export interface TransactionalEmailInput {
  to: string | null | undefined;
  emailIsSynthetic?: boolean;
  subject: string;
  html: string;
  templateKey: string;
  referenceType?: string;
  referenceId?: string;
  cc?: string[];
  bcc?: string[];
  replyTo?: string | null;
  attachments?: MicrosoftMailAttachment[];
  /** Override the default sender mailbox (e.g. for Microsoft Graph or Resend) */
  fromEmail?: string;
}

export interface TransactionalEmailResult {
  sent: boolean;
  provider?: ActiveEmailProvider;
  skipped?: string;
  providerMsgId?: string | null;
  errorMessage?: string | null;
}

export function isMicrosoftMailConfigured(env: AppEnv): boolean {
  return Boolean(
    env.MICROSOFT_TENANT_ID &&
      env.MICROSOFT_CLIENT_ID &&
      env.MICROSOFT_CLIENT_SECRET &&
      env.MICROSOFT_MAIL_FROM,
  );
}

export function isResendConfigured(env: AppEnv): boolean {
  return Boolean(env.RESEND_API_KEY);
}

/**
 * Resolves which transactional email provider should handle outbound mail.
 * - `EMAIL_PROVIDER=microsoft` -> requires Microsoft Graph credentials
 * - `EMAIL_PROVIDER=resend` -> requires RESEND_API_KEY
 * - `EMAIL_PROVIDER=auto` (default) -> prefers Microsoft Graph when configured, else Resend
 */
export function resolveEmailProvider(
  env: AppEnv,
): { provider: ActiveEmailProvider } | { provider: null; skipCode: string; reason: string } {
  const configured = env.EMAIL_PROVIDER ?? 'auto';

  if (configured === 'microsoft') {
    if (isMicrosoftMailConfigured(env)) {
      return { provider: 'microsoft' };
    }
    return {
      provider: null,
      skipCode: 'MICROSOFT_MAIL_NOT_CONFIGURED',
      reason:
        'EMAIL_PROVIDER=microsoft but MICROSOFT_TENANT_ID / MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET / MICROSOFT_MAIL_FROM are incomplete',
    };
  }

  if (configured === 'resend') {
    if (isResendConfigured(env)) {
      return { provider: 'resend' };
    }
    return {
      provider: null,
      skipCode: 'RESEND_NOT_CONFIGURED',
      reason: 'RESEND_API_KEY not configured',
    };
  }

  if (isMicrosoftMailConfigured(env)) {
    return { provider: 'microsoft' };
  }
  if (isResendConfigured(env)) {
    return { provider: 'resend' };
  }
  return {
    provider: null,
    skipCode: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    reason: 'Neither Microsoft Graph Mail nor Resend is configured',
  };
}

/**
 * Resolves the default operations inbox for urgent payment/system exception alerts.
 */
export function getDefaultOpsInbox(env: AppEnv): string {
  const candidate =
    env.OPS_ALERT_EMAIL ??
    env.MICROSOFT_MAIL_FROM ??
    env.RESEND_FROM_EMAIL ??
    'hello@firstrainfarms.com';
  // Extract bare address if formatted like "First Rain Farms <hello@firstrainfarms.com>"
  const angleMatch = /<([^>]+)>/.exec(candidate);
  return (angleMatch?.[1] ?? candidate).trim();
}

function filterDeliverableList(list?: string[]): string[] {
  if (!list || list.length === 0) return [];
  return list.filter((email): email is string => isDeliverableEmail(email, false));
}

function formatRecipientLog(to: string, cc: string[]): string {
  const raw = cc.length > 0 ? `${to} (cc: ${cc.join(', ')})` : to;
  return raw.slice(0, 255);
}

/**
 * Sends a transactional email ONLY after verifying `isDeliverableEmail()`
 * so Better Auth phone-only synthetic emails never bounce (AGENTS.md Invariant #2).
 *
 * Supports Microsoft Graph API (M365 / Exchange Online) and Resend, controlled by
 * `EMAIL_PROVIDER` (`microsoft` | `resend` | `auto`).
 */
export async function sendGuardedTransactionalEmail(
  input: TransactionalEmailInput,
): Promise<TransactionalEmailResult> {
  if (!isDeliverableEmail(input.to, input.emailIsSynthetic ?? false)) {
    return { sent: false, skipped: 'SYNTHETIC_OR_MISSING_EMAIL' };
  }

  const env = getEnv();
  const db = getDb();
  const resolution = resolveEmailProvider(env);

  if (!resolution.provider) {
    await db.insert(schema.notificationLogs).values({
      channel: 'EMAIL',
      templateKey: input.templateKey,
      recipient: input.to,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      status: 'QUEUED',
      errorMessage: resolution.reason,
    });
    return { sent: false, skipped: resolution.skipCode };
  }

  const safeCc = filterDeliverableList(input.cc);
  const safeBcc = filterDeliverableList(input.bcc);
  const loggedRecipient = formatRecipientLog(input.to, safeCc);
  const safeReplyTo = isDeliverableEmail(input.replyTo ?? undefined, false)
    ? input.replyTo!.trim()
    : env.MICROSOFT_MAIL_REPLY_TO;

  if (resolution.provider === 'microsoft') {
    try {
      const result = await sendMicrosoftGraphMail(
        {
          tenantId: env.MICROSOFT_TENANT_ID!,
          clientId: env.MICROSOFT_CLIENT_ID!,
          clientSecret: env.MICROSOFT_CLIENT_SECRET!,
          fromEmail: input.fromEmail ?? env.MICROSOFT_MAIL_FROM!,
          fromName: 'First Rain Farms',
          defaultReplyTo: safeReplyTo,
          saveToSentItems: env.MICROSOFT_MAIL_SAVE_TO_SENT_ITEMS === 'true',
        },
        {
          to: input.to,
          subject: input.subject,
          html: input.html,
          cc: safeCc.length > 0 ? safeCc : undefined,
          bcc: safeBcc.length > 0 ? safeBcc : undefined,
          replyTo: safeReplyTo,
          attachments: input.attachments,
        },
      );

      const providerMsgId = result.messageId ? `msgraph:${result.messageId}`.slice(0, 150) : null;
      await db.insert(schema.notificationLogs).values({
        channel: 'EMAIL',
        templateKey: input.templateKey,
        recipient: loggedRecipient,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        providerMsgId,
        status: 'SENT',
        errorMessage: null,
      });

      return { sent: true, provider: 'microsoft', providerMsgId };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'MICROSOFT_MAIL_ERROR';
      await db.insert(schema.notificationLogs).values({
        channel: 'EMAIL',
        templateKey: input.templateKey,
        recipient: loggedRecipient,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        status: 'FAILED',
        errorMessage: errMsg,
      });
      return { sent: false, provider: 'microsoft', errorMessage: errMsg };
    }
  }

  // Resend provider path
  const resend = new Resend(env.RESEND_API_KEY!);
  try {
    const res = await resend.emails.send({
      from: input.fromEmail ?? env.RESEND_FROM_EMAIL ?? 'First Rain Farms <hello@firstrainfarms.com>',
      to: input.to,
      ...(safeCc.length > 0 ? { cc: safeCc } : {}),
      ...(safeBcc.length > 0 ? { bcc: safeBcc } : {}),
      ...(safeReplyTo ? { replyTo: safeReplyTo } : {}),
      ...(input.attachments && input.attachments.length > 0
        ? {
            attachments: input.attachments.map((att) => ({
              filename: att.name,
              content: Buffer.from(att.contentBytes, 'base64'),
              contentType: att.contentType,
            })),
          }
        : {}),
      subject: input.subject,
      html: input.html,
    });

    const msgId = res.data?.id ?? null;
    await db.insert(schema.notificationLogs).values({
      channel: 'EMAIL',
      templateKey: input.templateKey,
      recipient: loggedRecipient,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      providerMsgId: msgId,
      status: res.error ? 'FAILED' : 'SENT',
      errorMessage: res.error ? res.error.message : null,
    });

    return {
      sent: !res.error,
      provider: 'resend',
      providerMsgId: msgId,
      errorMessage: res.error ? res.error.message : null,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'RESEND_ERROR';
    await db.insert(schema.notificationLogs).values({
      channel: 'EMAIL',
      templateKey: input.templateKey,
      recipient: loggedRecipient,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      status: 'FAILED',
      errorMessage: errMsg,
    });
    return { sent: false, provider: 'resend', errorMessage: errMsg };
  }
}
