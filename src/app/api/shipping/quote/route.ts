import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { selectExportShippingSlab } from '@/lib/checkout/engine';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';
import { getDomesticShippingRules } from '@/lib/settings/storefront-settings';
import {
  calculateDomesticDistanceShipping,
  normalizeDispatchMode,
  type DomesticOriginSource,
} from '@/lib/shipping/domestic-rates';
import {
  buildVendorOriginCandidates,
  lookupIndiaPincode,
  resolveZoneOriginCandidate,
} from '@/lib/shipping/india-pincodes';
import { calculateBillableWeightGrams, calculateShippingGst } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

const quoteSchema = z.object({
  destination_country_code: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).default('IN'),
  pincode: z.string().regex(/^\d{6}$/).optional().nullable(),
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1),
});

export async function POST(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';
  const rl = await checkSlidingLimit({
    prefix: 'shipping:quote',
    identifier: ip,
    requests: 60,
    window: '1 m',
    failOpen: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { serviceable: false, error: 'Too many shipping quote requests. Please wait a moment.' },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = quoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join('; ') },
      { status: 400 },
    );
  }

  const { destination_country_code, pincode, items } = parsed.data;
  const isExport = destination_country_code !== 'IN';
  const db = getDb();

  const variantIds = items.map((i) => i.variant_id);
  const rows = await db
    .select({
      variant: schema.productVariants,
      product: schema.products,
      vendor: schema.vendors,
      profile: schema.shippingProfiles,
    })
    .from(schema.productVariants)
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .innerJoin(
      schema.shippingProfiles,
      eq(schema.productVariants.shippingProfileId, schema.shippingProfiles.id),
    )
    .where(
      and(
        inArray(schema.productVariants.id, variantIds),
        eq(schema.productVariants.isActive, true),
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
      ),
    );

  // Include component vendors for any virtual bundles in the cart so vendor origin matches checkout 1:1
  const bundleComponentVendors = await db
    .select({
      bundleVariantId: schema.bundles.productVariantId,
      pickupPincode: schema.vendors.pickupPincode,
      village: schema.vendors.village,
      businessName: schema.vendors.businessName,
    })
    .from(schema.bundles)
    .innerJoin(schema.bundleItems, eq(schema.bundleItems.bundleId, schema.bundles.id))
    .innerJoin(
      schema.productVariants,
      eq(schema.bundleItems.componentVariantId, schema.productVariants.id),
    )
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .where(
      and(
        inArray(schema.bundles.productVariantId, variantIds),
        eq(schema.bundles.isActive, true),
        eq(schema.productVariants.isActive, true),
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
      ),
    );
  const bundleVendorsByVariant = new Map<
    string,
    Array<{ pickupPincode: string; village: string; businessName: string }>
  >();
  for (const bv of bundleComponentVendors) {
    const list = bundleVendorsByVariant.get(bv.bundleVariantId) ?? [];
    list.push({
      pickupPincode: bv.pickupPincode,
      village: bv.village,
      businessName: bv.businessName,
    });
    bundleVendorsByVariant.set(bv.bundleVariantId, list);
  }

  const byId = new Map(rows.map((r) => [r.variant.id, r]));
  let subtotalPaise = 0;
  let totalBillableGrams = 0;
  let maxDomesticBaseFee = 0;
  let minFreeAbove: number | null = null;
  let requiresLocal = false;
  const gstRates: number[] = [];
  const cartVendors: Array<{ pickupPincode: string; village: string; businessName: string }> = [];

  for (const item of items) {
    const rec = byId.get(item.variant_id);
    if (!rec) {
      return NextResponse.json({ error: `Unknown variant ${item.variant_id}` }, { status: 400 });
    }
    const bundleVendors = bundleVendorsByVariant.get(item.variant_id);
    if (bundleVendors && bundleVendors.length > 0) {
      cartVendors.push(...bundleVendors);
    } else {
      cartVendors.push({
        pickupPincode: rec.vendor.pickupPincode,
        village: rec.vendor.village,
        businessName: rec.vendor.businessName,
      });
    }
    if (isExport) {
      if (rec.variant.isMadeToOrder) {
        return NextResponse.json(
          {
            serviceable: false,
            error: `${rec.product.title} is freshly picked to order and currently ships within India only.`,
          },
          { status: 422 },
        );
      }
      const restricted = rec.product.restrictedCountryCodes ?? [];
      if (!rec.product.isExportEligible || restricted.includes(destination_country_code)) {
        return NextResponse.json(
          {
            serviceable: false,
            error: `${rec.product.title} is not eligible for export to ${destination_country_code}.`,
          },
          { status: 422 },
        );
      }
    }
    subtotalPaise += rec.variant.salePricePaise * item.quantity;
    const unitWeight = calculateBillableWeightGrams({
      deadWeightGrams: rec.variant.grossWeightGrams,
      lengthCm: rec.variant.lengthCm,
      widthCm: rec.variant.widthCm,
      heightCm: rec.variant.heightCm,
      isExport,
    });
    totalBillableGrams += unitWeight * item.quantity;
    gstRates.push(rec.variant.gstRateBps);

    if (rec.profile.requiresLocal) requiresLocal = true;
    if (rec.profile.baseFeePaise > maxDomesticBaseFee) maxDomesticBaseFee = rec.profile.baseFeePaise;
    if (rec.profile.freeAbovePaise != null) {
      minFreeAbove =
        minFreeAbove === null
          ? rec.profile.freeAbovePaise
          : Math.max(minFreeAbove, rec.profile.freeAbovePaise);
    }
  }

  if (!isExport) {
    const rules = await getDomesticShippingRules();
    let pincodeInfo: {
      city: string;
      state: string;
      localFreshOk: boolean;
      dispatchMode: 'MANUAL' | 'SHIPROCKET';
    } | null = null;
    let shippingFeePaise = 0;
    let freeThreshold: number | null = minFreeAbove ?? 99900;
    let dispatchMode: 'MANUAL' | 'SHIPROCKET' | null = null;
    let carrierLabel: string | null = null;
    let distanceKm: number | null = null;
    let matchedSlabLabel: string | null = null;
    let originSource: DomesticOriginSource | null = null;
    let originPincode: string | null = null;

    if (pincode) {
      const [pin] = await db
        .select()
        .from(schema.serviceablePincodes)
        .where(eq(schema.serviceablePincodes.pincode, pincode))
        .limit(1);
      if (!pin) {
        return NextResponse.json(
          { serviceable: false, error: `PIN ${pincode} is not currently serviceable.` },
          { status: 422 },
        );
      }
      if (requiresLocal && !pin.localFreshOk) {
        return NextResponse.json(
          {
            serviceable: false,
            error: `Fresh local produce cannot be delivered to PIN ${pincode}.`,
          },
          { status: 422 },
        );
      }

      const mode = normalizeDispatchMode(pin.dispatchMode);
      const destGeo = lookupIndiaPincode(pin.pincode);
      const zoneOrigin = resolveZoneOriginCandidate(pin);
      const vendorOrigins = buildVendorOriginCandidates(cartVendors);

      const calc = calculateDomesticDistanceShipping({
        rules,
        dispatchMode: mode,
        destinationLatLng: destGeo ? { lat: destGeo.lat, lng: destGeo.lng } : null,
        originLatLng: zoneOrigin ? { lat: zoneOrigin.lat, lng: zoneOrigin.lng } : null,
        originPincode: zoneOrigin?.pincode ?? null,
        originLabel: zoneOrigin?.label ?? null,
        vendorOrigins,
        subtotalPaise,
        fallbackBaseFeePaise: maxDomesticBaseFee,
        fallbackFreeAbovePaise: minFreeAbove,
      });

      shippingFeePaise = calc.shippingFeePaise;
      freeThreshold = calc.freeAbovePaise;
      dispatchMode = calc.dispatchMode;
      carrierLabel = calc.carrierLabel;
      distanceKm = calc.distanceKm;
      matchedSlabLabel = calc.matchedSlabLabel;
      originSource = calc.originSource;
      originPincode = calc.originPincode;
      pincodeInfo = {
        city: pin.city,
        state: pin.state,
        localFreshOk: pin.localFreshOk,
        dispatchMode: mode,
      };
    } else {
      const previewThreshold = minFreeAbove ?? 99900;
      freeThreshold = previewThreshold;
      shippingFeePaise = subtotalPaise >= previewThreshold ? 0 : maxDomesticBaseFee || 6900;
    }

    const { shippingGstRateBps, shippingTaxPaise } = calculateShippingGst({
      shippingFeePaise,
      itemGstRatesBps: gstRates,
      isExport: false,
    });

    return NextResponse.json({
      serviceable: true,
      is_export: false,
      billable_weight_grams: totalBillableGrams,
      subtotal_paise: subtotalPaise,
      shipping_fee_paise: shippingFeePaise,
      shipping_gst_rate_bps: shippingGstRateBps,
      shipping_tax_paise: shippingTaxPaise,
      free_shipping_threshold_paise: freeThreshold,
      dispatch_mode: dispatchMode,
      carrier_label: carrierLabel,
      distance_km: distanceKm,
      matched_slab_label: matchedSlabLabel,
      origin_source: originSource,
      origin_pincode: originPincode,
      pincode_info: pincodeInfo,
    });
  }

  // International weekly export slab rate lookup
  const allRates = await db
    .select()
    .from(schema.shippingZoneRates)
    .where(eq(schema.shippingZoneRates.isActive, true))
    .orderBy(asc(schema.shippingZoneRates.minWeightGrams));

  const countryRates = allRates.filter((r) =>
    (r.countryCodesJson ?? []).includes(destination_country_code),
  );
  if (countryRates.length === 0) {
    return NextResponse.json(
      { serviceable: false, error: `We do not currently ship to ${destination_country_code}.` },
      { status: 422 },
    );
  }

  let slab: (typeof countryRates)[number];
  try {
    slab = selectExportShippingSlab(countryRates, totalBillableGrams);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'EXPORT_WEIGHT_LIMIT_EXCEEDED';
    return NextResponse.json(
      {
        serviceable: false,
        error: `Parcel weight (${totalBillableGrams}g) exceeds our maximum weekly export slab for ${destination_country_code}. Please split into two orders.`,
        code: message,
      },
      { status: 422 },
    );
  }

  if (subtotalPaise < slab.minOrderPaise) {
    return NextResponse.json(
      {
        serviceable: false,
        error: `Minimum order for weekly export to ${destination_country_code} is ₹${Math.ceil(slab.minOrderPaise / 100)}.`,
        min_order_paise: slab.minOrderPaise,
      },
      { status: 422 },
    );
  }

  const shippingFeePaise =
    slab.freeAbovePaise && subtotalPaise >= slab.freeAbovePaise ? 0 : slab.baseRatePaise;

  const [openBatch] = await db
    .select()
    .from(schema.exportDispatchBatches)
    .where(
      and(
        eq(schema.exportDispatchBatches.corridor, slab.corridor),
        eq(schema.exportDispatchBatches.status, 'OPEN'),
      ),
    )
    .orderBy(asc(schema.exportDispatchBatches.cutoffAt))
    .limit(1);

  if (!openBatch) {
    return NextResponse.json(
      {
        serviceable: false,
        error: `No open weekly export batch is scheduled for ${destination_country_code} right now. Please check back shortly.`,
      },
      { status: 422 },
    );
  }

  return NextResponse.json({
    serviceable: true,
    is_export: true,
    corridor: slab.corridor,
    billable_weight_grams: totalBillableGrams,
    subtotal_paise: subtotalPaise,
    shipping_fee_paise: shippingFeePaise,
    shipping_gst_rate_bps: 0,
    shipping_tax_paise: 0,
    estimated_transit_days: slab.estimatedTransitDays,
    export_batch: {
      id: openBatch.id,
      batch_code: openBatch.batchCode,
      cutoff_at: openBatch.cutoffAt.toISOString(),
      scheduled_dispatch_date: openBatch.scheduledDispatchDate,
    },
  });
}
