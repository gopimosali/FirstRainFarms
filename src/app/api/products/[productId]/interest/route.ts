import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { formatSeasonalWindowRange } from '@/lib/catalog/seasonal';
import { getDb, schema } from '@/lib/db';
import { renderSeasonalInterestConfirmationEmail } from '@/lib/email/templates';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { seasonalInterestSubmitSchema } from '@/lib/seasonal-interest/validation';
import { checkSlidingLimit, verifyTurnstileToken } from '@/lib/security/rate-limit';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const { productId } = await context.params;
  if (!UUID_RE.test(productId)) {
    return NextResponse.json(
      { ok: false, error: 'Invalid product ID.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = seasonalInterestSubmitSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Please check your full name and email.';
    return NextResponse.json(
      { ok: false, error: firstIssue },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // Silently accept honeypot bot submissions without touching DB or email quota
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json(
      {
        ok: true,
        already_registered: false,
        message: 'Thank you! We have noted your interest in this seasonal harvest.',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!isDeliverableEmail(parsed.data.email, false)) {
    return NextResponse.json(
      { ok: false, error: 'Please enter a valid personal email address.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const [ipLimit, emailLimit] = await Promise.all([
    checkSlidingLimit({
      prefix: 'seasonal-interest:ip',
      identifier: ip,
      requests: 10,
      window: '15 m',
    }),
    checkSlidingLimit({
      prefix: 'seasonal-interest:email',
      identifier: parsed.data.email,
      requests: 5,
      window: '15 m',
    }),
  ]);

  const rateLimited = !ipLimit.allowed ? ipLimit : !emailLimit.allowed ? emailLimit : null;
  if (rateLimited) {
    return NextResponse.json(
      {
        ok: false,
        error: rateLimited.unavailable
          ? 'Our seasonal notice form is temporarily busy. Please try again shortly.'
          : 'Too many requests in a short time. Please wait a few minutes and try again.',
      },
      { status: rateLimited.unavailable ? 503 : 429, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const turnstile = await verifyTurnstileToken({
    token: parsed.data.turnstile_token,
    remoteIp: ip !== 'unknown' ? ip : undefined,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { ok: false, error: 'Please complete the quick security check and try again.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const db = getDb();
    const [product] = await db
      .select({
        id: schema.products.id,
        slug: schema.products.slug,
        title: schema.products.title,
        villageOrigin: schema.products.villageOrigin,
        stateOrigin: schema.products.stateOrigin,
        isSeasonal: schema.products.isSeasonal,
        seasonLabel: schema.products.seasonLabel,
        seasonStartsOn: schema.products.seasonStartsOn,
        seasonEndsOn: schema.products.seasonEndsOn,
      })
      .from(schema.products)
      .where(
        and(
          eq(schema.products.id, productId),
          eq(schema.products.approvalStatus, 'APPROVED'),
          isNull(schema.products.deletedAt),
        ),
      )
      .limit(1);

    if (!product) {
      return NextResponse.json(
        { ok: false, error: 'Product not found.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (!product.isSeasonal) {
      return NextResponse.json(
        {
          ok: false,
          error: 'This product is available year-round and does not use the seasonal interest list.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    let resolvedVariantId: string | null = null;
    let resolvedVariantLabel: string | null = null;
    if (parsed.data.variant_id) {
      const [variant] = await db
        .select({
          id: schema.productVariants.id,
          label: schema.productVariants.label,
        })
        .from(schema.productVariants)
        .where(
          and(
            eq(schema.productVariants.id, parsed.data.variant_id),
            eq(schema.productVariants.productId, product.id),
          ),
        )
        .limit(1);

      if (variant) {
        resolvedVariantId = variant.id;
        resolvedVariantLabel = variant.label;
      }
    }

    const session = await getFreshSessionWithPermissions().catch(() => null);
    const userId = session?.user.id ?? null;

    const inserted = await db
      .insert(schema.seasonalProductInterests)
      .values({
        productId: product.id,
        variantId: resolvedVariantId,
        userId,
        fullName: parsed.data.full_name,
        email: parsed.data.email,
        seasonLabel: product.seasonLabel ?? null,
        seasonStartsOn: product.seasonStartsOn ?? null,
        source: parsed.data.source,
      })
      .onConflictDoNothing()
      .returning({ id: schema.seasonalProductInterests.id });

    const isNewSignup = inserted.length > 0;

    if (!isNewSignup) {
      await db
        .update(schema.seasonalProductInterests)
        .set({
          fullName: parsed.data.full_name,
          ...(resolvedVariantId ? { variantId: resolvedVariantId } : {}),
          ...(userId ? { userId } : {}),
          seasonLabel: product.seasonLabel ?? null,
          seasonStartsOn: product.seasonStartsOn ?? null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.seasonalProductInterests.productId, product.id),
            eq(schema.seasonalProductInterests.email, parsed.data.email),
            isNull(schema.seasonalProductInterests.notifiedAt),
          ),
        );
    } else {
      const interestId = inserted[0]!.id;
      try {
        const supportSettings = await getPaymentSupportSettings();
        const baseUrl = (
          process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com'
        ).replace(/\/$/, '');
        const html = renderSeasonalInterestConfirmationEmail({
          fullName: parsed.data.full_name,
          productTitle: product.title,
          villageOrigin: product.villageOrigin,
          stateOrigin: product.stateOrigin,
          seasonLabel: product.seasonLabel,
          windowRangeLabel: formatSeasonalWindowRange(
            product.seasonStartsOn,
            product.seasonEndsOn,
          ),
          variantLabel: resolvedVariantLabel,
          productUrl: `${baseUrl}/products/${product.slug}`,
          supportEmail: supportSettings.support_email,
        });

        await sendGuardedTransactionalEmail({
          to: parsed.data.email,
          emailIsSynthetic: false,
          subject: `You're on the early list for ${product.title} — First Rain Farms`,
          html,
          templateKey: 'seasonal_interest_confirmation',
          referenceType: 'SEASONAL_INTEREST',
          referenceId: interestId,
        });
      } catch (mailErr) {
        console.error('[api/products/interest] confirmation email failed:', mailErr);
      }
    }

    return NextResponse.json(
      {
        ok: true,
        already_registered: !isNewSignup,
        product_title: product.title,
        message: isNewSignup
          ? `Thank you, ${parsed.data.full_name.split(/\s+/)[0]}! We'll email you at ${parsed.data.email} as soon as ${product.title} opens for the season.`
          : `You're already on the early harvest list for ${product.title}! We've refreshed your details for ${parsed.data.email}.`,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('[api/products/interest] failed to record seasonal interest:', err);
    return NextResponse.json(
      {
        ok: false,
        error: 'We could not save your seasonal interest right now. Please try again shortly.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
