import { headers } from 'next/headers';
import { type z } from 'zod';
import {
  requirePermission,
  requireStepUpAuth,
  type SessionWithPermissions,
} from '@/lib/auth/guards';
import { type Permission } from '@/lib/auth/permissions';
import { type Database, getDb, schema } from '@/lib/db';

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string };

export interface AuditContext {
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

const STEP_UP_PERMISSIONS = new Set<Permission>([
  'payouts:execute',
  'orders:refund',
  'users:manage',
]);

/**
 * Reusable guarded mutation pattern:
 * Zod validation -> live DB permission check (+ step-up for high-risk finance/RBAC)
 * -> PostgreSQL transaction -> immutable audit_logs entry -> typed result.
 */
export async function executeGuardedMutation<TSchema extends z.ZodTypeAny, TResult>(opts: {
  permission: Permission;
  schema: TSchema;
  rawInput: unknown;
  requireVendor?: boolean;
  handler: (ctx: {
    tx: Parameters<Parameters<Database['transaction']>[0]>[0];
    input: z.infer<TSchema>;
    session: SessionWithPermissions;
    vendorId: string | null;
    ipAddress: string | null;
  }) => Promise<{ data: TResult; audit?: AuditContext | AuditContext[] }>;
}): Promise<ActionResult<TResult>> {
  const parsed = opts.schema.safeParse(opts.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }

  let session: SessionWithPermissions;
  try {
    session = STEP_UP_PERMISSIONS.has(opts.permission)
      ? await requireStepUpAuth(opts.permission)
      : await requirePermission(opts.permission);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return { ok: false, code, error: code };
  }

  if (opts.requireVendor && !session.user.vendorId) {
    return { ok: false, code: 'VENDOR_SCOPE_REQUIRED', error: 'Vendor scope is required' };
  }

  const reqHeaders = await headers();
  const ipAddress =
    reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    reqHeaders.get('x-real-ip') ??
    null;

  try {
    const db = getDb();
    const data = await db.transaction(async (tx) => {
      const result = await opts.handler({
        tx,
        input: parsed.data,
        session,
        vendorId: session.user.vendorId,
        ipAddress,
      });

      if (result.audit) {
        const entries = Array.isArray(result.audit) ? result.audit : [result.audit];
        for (const entry of entries) {
          await tx.insert(schema.auditLogs).values({
            actorUserId: session.user.id,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId,
            beforeJson: entry.before ?? null,
            afterJson: entry.after ?? null,
            ipAddress,
          });
        }
      }

      return result.data;
    });

    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return { ok: false, code: message.split(':')[0] ?? 'INTERNAL_ERROR', error: message };
  }
}
