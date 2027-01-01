import { and, desc, eq, ilike, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';

export type SeasonalInterestStatusFilter = 'ALL' | 'PENDING' | 'NOTIFIED';

export interface SeasonalInterestRow {
  id: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  villageOrigin: string;
  stateOrigin: string;
  isSeasonal: boolean;
  seasonLabel: string | null;
  seasonStartsOn: string | null;
  seasonEndsOn: string | null;
  variantId: string | null;
  variantLabel: string | null;
  fullName: string;
  email: string;
  source: string;
  notifiedAt: string | null;
  createdAt: string;
}

export interface SeasonalInterestProductSummary {
  productId: string;
  productTitle: string;
  productSlug: string;
  isSeasonal: boolean;
  seasonLabel: string | null;
  seasonStartsOn: string | null;
  seasonEndsOn: string | null;
  totalCount: number;
  pendingCount: number;
  notifiedCount: number;
}

export interface AdminSeasonalInterestData {
  items: SeasonalInterestRow[];
  productSummaries: SeasonalInterestProductSummary[];
  counts: {
    total: number;
    pending: number;
    notified: number;
    productsWithInterest: number;
  };
}

export async function getAdminSeasonalInterestData(options?: {
  productId?: string | null;
  status?: SeasonalInterestStatusFilter;
  searchQuery?: string;
  limit?: number;
}): Promise<AdminSeasonalInterestData> {
  const db = getDb();
  const limit = Math.min(Math.max(options?.limit ?? 150, 1), 500);
  const status = options?.status ?? 'ALL';
  const search = options?.searchQuery?.trim() ?? '';

  const conditions = [];
  if (options?.productId) {
    conditions.push(eq(schema.seasonalProductInterests.productId, options.productId));
  }
  if (status === 'PENDING') {
    conditions.push(isNull(schema.seasonalProductInterests.notifiedAt));
  } else if (status === 'NOTIFIED') {
    conditions.push(isNotNull(schema.seasonalProductInterests.notifiedAt));
  }
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(schema.seasonalProductInterests.fullName, pattern),
        ilike(schema.seasonalProductInterests.email, pattern),
        ilike(schema.products.title, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rawRows, productAggRows] = await Promise.all([
    db
      .select({
        id: schema.seasonalProductInterests.id,
        productId: schema.seasonalProductInterests.productId,
        productTitle: schema.products.title,
        productSlug: schema.products.slug,
        villageOrigin: schema.products.villageOrigin,
        stateOrigin: schema.products.stateOrigin,
        isSeasonal: schema.products.isSeasonal,
        seasonLabel: sql<string | null>`COALESCE(${schema.products.seasonLabel}, ${schema.seasonalProductInterests.seasonLabel})`,
        seasonStartsOn: schema.products.seasonStartsOn,
        seasonEndsOn: schema.products.seasonEndsOn,
        variantId: schema.seasonalProductInterests.variantId,
        variantLabel: schema.productVariants.label,
        fullName: schema.seasonalProductInterests.fullName,
        email: schema.seasonalProductInterests.email,
        source: schema.seasonalProductInterests.source,
        notifiedAt: schema.seasonalProductInterests.notifiedAt,
        createdAt: schema.seasonalProductInterests.createdAt,
      })
      .from(schema.seasonalProductInterests)
      .innerJoin(
        schema.products,
        eq(schema.seasonalProductInterests.productId, schema.products.id),
      )
      .leftJoin(
        schema.productVariants,
        eq(schema.seasonalProductInterests.variantId, schema.productVariants.id),
      )
      .where(whereClause)
      .orderBy(desc(schema.seasonalProductInterests.createdAt))
      .limit(limit),

    db
      .select({
        productId: schema.products.id,
        productTitle: schema.products.title,
        productSlug: schema.products.slug,
        isSeasonal: schema.products.isSeasonal,
        seasonLabel: schema.products.seasonLabel,
        seasonStartsOn: schema.products.seasonStartsOn,
        seasonEndsOn: schema.products.seasonEndsOn,
        totalCount: sql<number>`count(*)::int`,
        pendingCount: sql<number>`count(*) FILTER (WHERE ${schema.seasonalProductInterests.notifiedAt} IS NULL)::int`,
        notifiedCount: sql<number>`count(*) FILTER (WHERE ${schema.seasonalProductInterests.notifiedAt} IS NOT NULL)::int`,
      })
      .from(schema.seasonalProductInterests)
      .innerJoin(
        schema.products,
        eq(schema.seasonalProductInterests.productId, schema.products.id),
      )
      .groupBy(
        schema.products.id,
        schema.products.title,
        schema.products.slug,
        schema.products.isSeasonal,
        schema.products.seasonLabel,
        schema.products.seasonStartsOn,
        schema.products.seasonEndsOn,
      )
      .orderBy(
        desc(
          sql`count(*) FILTER (WHERE ${schema.seasonalProductInterests.notifiedAt} IS NULL)`,
        ),
        desc(sql`count(*)`),
      ),
  ]);

  const productSummaries: SeasonalInterestProductSummary[] = productAggRows.map((row) => ({
    productId: row.productId,
    productTitle: row.productTitle,
    productSlug: row.productSlug,
    isSeasonal: row.isSeasonal,
    seasonLabel: row.seasonLabel,
    seasonStartsOn: row.seasonStartsOn,
    seasonEndsOn: row.seasonEndsOn,
    totalCount: Number(row.totalCount ?? 0),
    pendingCount: Number(row.pendingCount ?? 0),
    notifiedCount: Number(row.notifiedCount ?? 0),
  }));

  const totals = productSummaries.reduce(
    (acc, item) => ({
      total: acc.total + item.totalCount,
      pending: acc.pending + item.pendingCount,
      notified: acc.notified + item.notifiedCount,
    }),
    { total: 0, pending: 0, notified: 0 },
  );

  return {
    items: rawRows.map((row) => ({
      id: row.id,
      productId: row.productId,
      productTitle: row.productTitle,
      productSlug: row.productSlug,
      villageOrigin: row.villageOrigin,
      stateOrigin: row.stateOrigin,
      isSeasonal: row.isSeasonal,
      seasonLabel: row.seasonLabel,
      seasonStartsOn: row.seasonStartsOn,
      seasonEndsOn: row.seasonEndsOn,
      variantId: row.variantId,
      variantLabel: row.variantLabel,
      fullName: row.fullName,
      email: row.email,
      source: row.source,
      notifiedAt: row.notifiedAt ? row.notifiedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    })),
    productSummaries,
    counts: {
      total: totals.total,
      pending: totals.pending,
      notified: totals.notified,
      productsWithInterest: productSummaries.length,
    },
  };
}

/**
 * Non-PII aggregate interest counts for a single product (safe for products:read).
 */
export async function getProductSeasonalInterestCounts(
  productId: string,
): Promise<{ total: number; pending: number; notified: number }> {
  const db = getDb();
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) FILTER (WHERE ${schema.seasonalProductInterests.notifiedAt} IS NULL)::int`,
      notified: sql<number>`count(*) FILTER (WHERE ${schema.seasonalProductInterests.notifiedAt} IS NOT NULL)::int`,
    })
    .from(schema.seasonalProductInterests)
    .where(eq(schema.seasonalProductInterests.productId, productId));

  return {
    total: Number(row?.total ?? 0),
    pending: Number(row?.pending ?? 0),
    notified: Number(row?.notified ?? 0),
  };
}
