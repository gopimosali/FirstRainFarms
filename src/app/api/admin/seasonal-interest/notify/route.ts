import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth/guards';
import { formatSeasonalWindowRange } from '@/lib/catalog/seasonal';
import { getDb, schema } from '@/lib/db';
import { renderSeasonalHarvestOpenEmail } from '@/lib/email/templates';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { notifySeasonalInterestSchema } from '@/lib/seasonal-interest/validation';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let session;
  try {
    session = await requirePermission('promotions:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = notifySeasonalInterestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid notification payload.' },
      { status: 400 },
    );
  }

  const db = getDb();
  const [product] = await db
    .select({
      id: schema.products.id,
      slug: schema.products.slug,
      title: schema.products.title,
      villageOrigin: schema.products.villageOrigin,
      stateOrigin: schema.products.stateOrigin,
      seasonLabel: schema.products.seasonLabel,
      seasonStartsOn: schema.products.seasonStartsOn,
      seasonEndsOn: schema.products.seasonEndsOn,
    })
    .from(schema.products)
    .where(and(eq(schema.products.id, parsed.data.product_id), isNull(schema.products.deletedAt)))
    .limit(1);

  if (!product) {
    return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
  }

  const pendingRows = await db
    .select({
      id: schema.seasonalProductInterests.id,
      fullName: schema.seasonalProductInterests.fullName,
      email: schema.seasonalProductInterests.email,
    })
    .from(schema.seasonalProductInterests)
    .where(
      and(
        eq(schema.seasonalProductInterests.productId, product.id),
        isNull(schema.seasonalProductInterests.notifiedAt),
      ),
    )
    .orderBy(asc(schema.seasonalProductInterests.createdAt))
    .limit(200);

  if (pendingRows.length === 0) {
    return NextResponse.json(
      {
        ok: true,
        notified_count: 0,
        failed_count: 0,
        message: 'All interested buyers for this product have already been notified.',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const now = new Date();
  const customNote = parsed.data.custom_note?.trim() || null;
  let notifiedIds: string[] = [];
  let failedCount = 0;

  if (parsed.data.mode === 'mark_notified_only') {
    notifiedIds = pendingRows.map((row) => row.id);
  } else {
    const supportSettings = await getPaymentSupportSettings();
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com').replace(
      /\/$/,
      '',
    );
    const productUrl = `${baseUrl}/products/${product.slug}`;
    const windowRangeLabel = formatSeasonalWindowRange(
      product.seasonStartsOn,
      product.seasonEndsOn,
    );

    for (const row of pendingRows) {
      const html = renderSeasonalHarvestOpenEmail({
        fullName: row.fullName,
        productTitle: product.title,
        villageOrigin: product.villageOrigin,
        stateOrigin: product.stateOrigin,
        seasonLabel: product.seasonLabel,
        windowRangeLabel,
        customNote,
        productUrl,
        supportEmail: supportSettings.support_email,
      });

      const res = await sendGuardedTransactionalEmail({
        to: row.email,
        emailIsSynthetic: false,
        subject: `${product.title} is now open for the season — First Rain Farms`,
        html,
        templateKey: 'seasonal_harvest_open',
        referenceType: 'SEASONAL_INTEREST',
        referenceId: row.id,
      });

      if (res.sent) {
        notifiedIds.push(row.id);
      } else {
        failedCount += 1;
      }
    }
  }

  if (notifiedIds.length > 0) {
    await db
      .update(schema.seasonalProductInterests)
      .set({
        notifiedAt: now,
        notifiedBy: session.user.id,
        updatedAt: now,
      })
      .where(
        and(
          inArray(schema.seasonalProductInterests.id, notifiedIds),
          isNull(schema.seasonalProductInterests.notifiedAt),
        ),
      );
  }

  await db.insert(schema.auditLogs).values({
    actorUserId: session.user.id,
    action: 'SEASONAL_INTEREST_NOTIFIED',
    entityType: 'PRODUCT',
    entityId: product.id,
    afterJson: {
      product_title: product.title,
      mode: parsed.data.mode,
      notified_count: notifiedIds.length,
      failed_count: failedCount,
      has_custom_note: Boolean(customNote),
    },
  });

  revalidatePath('/admin/seasonal-interest');
  revalidatePath(`/admin/products/${product.id}`);

  return NextResponse.json(
    {
      ok: true,
      notified_count: notifiedIds.length,
      failed_count: failedCount,
      message:
        parsed.data.mode === 'mark_notified_only'
          ? `Marked ${notifiedIds.length} interested buyer${notifiedIds.length === 1 ? '' : 's'} as notified.`
          : notifiedIds.length > 0
            ? `Sent harvest-open email to ${notifiedIds.length} buyer${notifiedIds.length === 1 ? '' : 's'}${failedCount > 0 ? ` (${failedCount} failed and remain pending)` : ''}.`
            : `No emails could be delivered (${failedCount} failed — check email provider settings). Pending signups were preserved.`,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
