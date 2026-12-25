import { asc, eq } from 'drizzle-orm';
import {
  DeliveryZonesWorkspace,
  type ActivePincodeRow,
  type VendorHubShortcut,
} from '@/components/console/shipping/DeliveryZonesWorkspace';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getDomesticShippingRulesUncached } from '@/lib/settings/storefront-settings';
import {
  computeEstimatedRoadKm,
  normalizeDispatchMode,
} from '@/lib/shipping/domestic-rates';
import { lookupIndiaPincode } from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

export default async function AdminShippingPage() {
  await requirePermission('shipping:manage');

  const db = getDb();
  const [pincodeRows, vendorRows, initialRules] = await Promise.all([
    db
      .select()
      .from(schema.serviceablePincodes)
      .orderBy(
        asc(schema.serviceablePincodes.state),
        asc(schema.serviceablePincodes.city),
        asc(schema.serviceablePincodes.pincode),
      ),
    db
      .select({
        id: schema.vendors.id,
        name: schema.vendors.businessName,
        village: schema.vendors.village,
        pickupPincode: schema.vendors.pickupPincode,
      })
      .from(schema.vendors)
      .where(eq(schema.vendors.status, 'APPROVED'))
      .orderBy(asc(schema.vendors.village))
      .limit(12),
    getDomesticShippingRulesUncached(),
  ]);

  const initialPincodes: ActivePincodeRow[] = pincodeRows.map((row) => {
    const geo = lookupIndiaPincode(row.pincode);
    const originPinGeo = row.originPincode ? lookupIndiaPincode(row.originPincode) : null;
    const originCoords =
      row.originLat != null && row.originLng != null
        ? { lat: row.originLat, lng: row.originLng }
        : originPinGeo
          ? { lat: originPinGeo.lat, lng: originPinGeo.lng }
          : { lat: initialRules.default_origin_lat, lng: initialRules.default_origin_lng };

    const distanceKm = geo
      ? computeEstimatedRoadKm(
          originCoords,
          { lat: geo.lat, lng: geo.lng },
          initialRules.road_distance_factor,
        )
      : null;

    return {
      pincode: row.pincode,
      city: row.city,
      state: row.state,
      localFreshOk: row.localFreshOk,
      dispatchMode: normalizeDispatchMode(row.dispatchMode),
      originPincode: row.originPincode ?? null,
      originLat: row.originLat ?? null,
      originLng: row.originLng ?? null,
      distanceKm,
      deliverySlots: row.deliverySlots ?? [],
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      places: geo?.places ?? '',
    };
  });

  const vendorHubs: VendorHubShortcut[] = vendorRows.filter((v) =>
    /^\d{6}$/.test(v.pickupPincode),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">
          Delivery Zones, Dispatch Modes &amp; Distance Slabs
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Pick any village, hub PIN code, or lat/lng on the map to assign PIN codes to{' '}
          <strong>Manual (Farmer / Local Rider)</strong> or <strong>Shiprocket</strong>, and manage
          km-based shipping slabs.
        </p>
      </div>

      <DeliveryZonesWorkspace
        initialPincodes={initialPincodes}
        vendorHubs={vendorHubs}
        initialRules={initialRules}
      />
    </div>
  );
}
