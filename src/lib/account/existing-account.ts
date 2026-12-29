import { and, eq, or, sql } from 'drizzle-orm';
import { isDeliverableEmail, normalizeShippingPhoneE164 } from '@/lib/auth/email-guard';
import { getDb, schema } from '@/lib/db';

export interface ExistingAccountLookupResult {
  exists: boolean;
  status: string | null;
}

/**
 * Checks whether a checkout mobile number or deliverable email already belongs
 * to an existing First Rain Farms account (`public.users`).
 * Used to prompt returning shoppers to sign in first (preserving their cart)
 * rather than creating a disconnected guest order.
 */
export async function findExistingAccountByContact(input: {
  phone?: string | null;
  email?: string | null;
  destinationCountryCode?: string;
}): Promise<ExistingAccountLookupResult> {
  const conditions = [];

  if (input.phone && input.phone.trim().length >= 8) {
    try {
      const normalizedPhone = normalizeShippingPhoneE164(
        input.phone,
        input.destinationCountryCode ?? 'IN',
      );
      conditions.push(eq(schema.users.phoneE164, normalizedPhone));
    } catch {
      // Ignore unparseable partial phone input
    }
  }

  if (isDeliverableEmail(input.email, false)) {
    const emailLower = input.email.trim().toLowerCase();
    conditions.push(
      and(
        eq(schema.users.emailIsSynthetic, false),
        sql`LOWER(${schema.users.email}) = ${emailLower}`,
      ),
    );
  }

  if (conditions.length === 0) {
    return { exists: false, status: null };
  }

  const db = getDb();
  const [row] = await db
    .select({ id: schema.users.id, status: schema.users.status })
    .from(schema.users)
    .where(conditions.length === 1 ? conditions[0]! : or(...conditions))
    .limit(1);

  return row ? { exists: true, status: row.status } : { exists: false, status: null };
}
