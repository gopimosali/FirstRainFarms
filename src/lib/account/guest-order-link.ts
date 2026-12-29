import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  isSameAddressFingerprint,
  MAX_SAVED_ADDRESSES,
  normalizeAddressPhone,
} from '@/lib/account/addresses';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getDb, schema } from '@/lib/db';

export interface LinkGuestOrdersResult {
  linkedOrders: number;
  savedAddresses: number;
}

/**
 * Safely links prior guest orders (`orders.user_id IS NULL`) matching a user's
 * VERIFIED phone number (`phone_number_verified = true`) or VERIFIED deliverable
 * email (`email_verified = true` && `!email_is_synthetic`).
 *
 * Also saves the shipping address into `customer_addresses` for non-cancelled,
 * non-expired guest orders where the shopper opted into "Create an account"
 * (`attribution_json.guest_account_requested === true`), and upgrades placeholder
 * `'First Rain Customer'` names on phone-OTP signups.
 *
 * Strictly requires verified contact info so unverified checkout inputs can NEVER
 * hijack or pre-squat another person's account.
 */
export async function linkGuestOrdersAndAddressesForUser(
  userId: string,
): Promise<LinkGuestOrdersResult> {
  const db = getDb();
  const [userRow] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      emailVerified: schema.users.emailVerified,
      emailIsSynthetic: schema.users.emailIsSynthetic,
      phoneE164: schema.users.phoneE164,
      phoneNumberVerified: schema.users.phoneNumberVerified,
      status: schema.users.status,
    })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);

  if (!userRow || userRow.status !== 'ACTIVE') {
    return { linkedOrders: 0, savedAddresses: 0 };
  }

  const matchConditions = [];
  if (userRow.phoneNumberVerified && userRow.phoneE164) {
    matchConditions.push(eq(schema.orders.customerPhoneE164, userRow.phoneE164));
  }
  if (userRow.emailVerified && isDeliverableEmail(userRow.email, userRow.emailIsSynthetic)) {
    const emailLower = userRow.email.trim().toLowerCase();
    matchConditions.push(sql`LOWER(${schema.orders.customerEmail}) = ${emailLower}`);
  }

  if (matchConditions.length === 0) {
    return { linkedOrders: 0, savedAddresses: 0 };
  }

  const candidateOrders = await db
    .select({
      id: schema.orders.id,
      customerName: schema.orders.customerName,
      customerPhoneE164: schema.orders.customerPhoneE164,
      shippingAddressJson: schema.orders.shippingAddressJson,
      attributionJson: schema.orders.attributionJson,
      paymentStatus: schema.orders.paymentStatus,
      fulfillmentStatus: schema.orders.fulfillmentStatus,
    })
    .from(schema.orders)
    .where(and(isNull(schema.orders.userId), or(...matchConditions)))
    .orderBy(desc(schema.orders.createdAt))
    .limit(50);

  if (candidateOrders.length === 0) {
    return { linkedOrders: 0, savedAddresses: 0 };
  }

  return db.transaction(async (tx) => {
    // Serialize concurrent sign-ins for this user so addresses are never duplicated or exceed cap
    await tx.execute(sql`SELECT id FROM public.users WHERE id = ${userRow.id} FOR UPDATE`);

    const now = new Date();
    const orderIds = candidateOrders.map((o) => o.id);

    const linkedRows = await tx
      .update(schema.orders)
      .set({ userId: userRow.id, updatedAt: now })
      .where(and(inArray(schema.orders.id, orderIds), isNull(schema.orders.userId)))
      .returning({ id: schema.orders.id });

    if (linkedRows.length === 0) {
      return { linkedOrders: 0, savedAddresses: 0 };
    }

    const linkedIdSet = new Set(linkedRows.map((r) => r.id));
    const linkedOrders = candidateOrders.filter((o) => linkedIdSet.has(o.id));

    // Upgrade phone-OTP placeholder name from the shopper's most recent linked checkout
    const latestRealName = linkedOrders
      .map((o) => o.customerName.trim())
      .find((n) => n.length >= 2 && n.toLowerCase() !== 'first rain customer');
    if (
      latestRealName &&
      userRow.name.trim().toLowerCase() === 'first rain customer'
    ) {
      await tx
        .update(schema.users)
        .set({ name: latestRealName.slice(0, 150), updatedAt: now })
        .where(eq(schema.users.id, userRow.id));
    }

    // Auto-save addresses ONLY for non-cancelled, non-expired orders where guest opted in
    const optedInOrders = linkedOrders.filter((o) => {
      if (o.fulfillmentStatus === 'CANCELLED' || o.paymentStatus === 'EXPIRED') return false;
      const attr = o.attributionJson as Record<string, unknown> | null;
      return attr?.guest_account_requested === true;
    });

    if (optedInOrders.length === 0) {
      return { linkedOrders: linkedRows.length, savedAddresses: 0 };
    }

    const existingAddresses = await tx
      .select({
        id: schema.customerAddresses.id,
        recipientName: schema.customerAddresses.recipientName,
        line1: schema.customerAddresses.line1,
        pincode: schema.customerAddresses.pincode,
        isDefault: schema.customerAddresses.isDefault,
      })
      .from(schema.customerAddresses)
      .where(eq(schema.customerAddresses.userId, userRow.id));

    const knownFingerprints = [...existingAddresses];
    let hasDefault = existingAddresses.some((a) => a.isDefault);
    let savedAddresses = 0;

    for (const order of optedInOrders) {
      if (knownFingerprints.length >= MAX_SAVED_ADDRESSES) break;

      const addr =
        order.shippingAddressJson && typeof order.shippingAddressJson === 'object'
          ? (order.shippingAddressJson as Record<string, unknown>)
          : null;
      if (!addr) continue;

      const line1 = typeof addr.line1 === 'string' ? addr.line1.trim() : '';
      const line2 = typeof addr.line2 === 'string' ? addr.line2.trim() || null : null;
      const landmark = typeof addr.landmark === 'string' ? addr.landmark.trim() || null : null;
      const city = typeof addr.city === 'string' ? addr.city.trim() : '';
      const state = typeof addr.state === 'string' ? addr.state.trim() : '';
      const pincode =
        typeof addr.pincode === 'string'
          ? addr.pincode.trim()
          : typeof addr.postal_code === 'string'
            ? addr.postal_code.trim()
            : '';

      if (line1.length < 3 || city.length < 2 || state.length < 2 || pincode.length < 3) {
        continue;
      }

      const recipientName = order.customerName.trim().slice(0, 150);
      if (recipientName.length < 2) continue;

      let phoneE164: string;
      try {
        phoneE164 = normalizeAddressPhone(order.customerPhoneE164);
      } catch {
        continue;
      }

      const duplicate = knownFingerprints.some((k) =>
        isSameAddressFingerprint(
          { recipientName: k.recipientName, line1: k.line1, pincode: k.pincode },
          { recipientName, line1, pincode },
        ),
      );
      if (duplicate) continue;

      const attr = order.attributionJson as Record<string, unknown> | null;
      const rawLabel =
        typeof attr?.guest_address_label === 'string' ? attr.guest_address_label.trim() : '';
      const label = rawLabel.length > 0 ? rawLabel.slice(0, 40) : 'Home';

      const makeDefault = !hasDefault;
      await tx.insert(schema.customerAddresses).values({
        userId: userRow.id,
        label,
        recipientName,
        phoneE164,
        line1: line1.slice(0, 200),
        line2: line2 ? line2.slice(0, 200) : null,
        landmark: landmark ? landmark.slice(0, 150) : null,
        city: city.slice(0, 100),
        state: state.slice(0, 100),
        pincode: pincode.slice(0, 10),
        isDefault: makeDefault,
        updatedAt: now,
      });

      hasDefault = true;
      savedAddresses += 1;
      knownFingerprints.push({
        id: `new-${savedAddresses}`,
        recipientName,
        line1,
        pincode,
        isDefault: makeDefault,
      });
    }

    return { linkedOrders: linkedRows.length, savedAddresses };
  });
}
