import { asc, eq } from 'drizzle-orm';
import {
  DeliveryZonesWorkspace,
  type ActivePincodeRow,
  type VendorHubShortcut,
} from '@/components/console/shipping/DeliveryZonesWorkspace';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { lookupIndiaPincode } from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

export default async function AdminShippingPage() {
  await requirePermission('shipping:manage');

  const db = getDb();
  const [pincodeRows, vendorRows] = await Promise.all([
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
  ]);

  const initialPincodes: ActivePincodeRow[] = pincodeRows.map((row) => {
    const geo = lookupIndiaPincode(row.pincode);
    return {
      pincode: row.pincode,
      city: row.city,
      state: row.state,
      localFreshOk: row.localFreshOk,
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
          Delivery Zones &amp; Serviceable PIN Codes
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Pick any village, hub PIN code, or point on the map to grab all Indian PIN codes within a
          chosen kilometer radius and enable them for local fresh or standard delivery.
        </p>
      </div>

      <DeliveryZonesWorkspace initialPincodes={initialPincodes} vendorHubs={vendorHubs} />
    </div>
  );
}
