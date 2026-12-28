import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getProductReviewsPageData } from '@/lib/reviews/queries';
import { productReviewsQuerySchema } from '@/lib/reviews/validation';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const { productId } = await context.params;
  if (!UUID_RE.test(productId)) {
    return NextResponse.json({ error: 'Invalid product ID' }, { status: 400 });
  }

  const url = new URL(request.url);
  const parsed = productReviewsQuerySchema.safeParse({
    sort: url.searchParams.get('sort') ?? undefined,
    rating: url.searchParams.get('rating') ?? undefined,
    with_photos: url.searchParams.get('with_photos') ?? undefined,
    page: url.searchParams.get('page') ?? undefined,
    limit: url.searchParams.get('limit') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid review query parameters' },
      { status: 400 },
    );
  }

  const db = getDb();
  const [product] = await db
    .select({
      id: schema.products.id,
      vendorId: schema.products.vendorId,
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
    return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  }

  const session = await getFreshSessionWithPermissions().catch(() => null);
  const data = await getProductReviewsPageData({
    productId: product.id,
    productVendorId: product.vendorId,
    sort: parsed.data.sort,
    rating: parsed.data.rating,
    withPhotosOnly: parsed.data.with_photos,
    page: parsed.data.page,
    limit: parsed.data.limit,
    currentUser: session
      ? {
          id: session.user.id,
          vendorId: session.user.vendorId,
          phoneE164: session.user.phoneE164,
          email: session.user.email,
          emailVerified: session.user.emailVerified,
          emailIsSynthetic: session.user.emailIsSynthetic,
        }
      : null,
  });

  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
