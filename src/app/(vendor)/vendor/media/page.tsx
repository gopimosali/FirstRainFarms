import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { MediaUploadDropzone } from '@/components/console/MediaUploadDropzone';
import { requireAnyVendorScope } from '@/lib/auth/guards';
import { getCentralMediaLibrary } from '@/lib/media/library';

export const dynamic = 'force-dynamic';

export default async function VendorMediaPage() {
  const { session, vendorId } = await requireAnyVendorScope(['products:read', 'media:manage']);
  const canUpload =
    session.permissions.has('media:manage') || session.permissions.has('products:write');
  const assets = await getCentralMediaLibrary({ vendorId });
  const r2Configured = Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="My Photos & Media"
        description="Upload your farm and product photos once and reuse them across any of your products."
      />

      {canUpload && <MediaUploadDropzone r2Configured={r2Configured} canPromotePublic={false} />}

      {assets.length === 0 ? (
        <EmptyState
          title="No uploaded media yet"
          description="Upload product photos above; verified images become immediately available in your Product Editor."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs"
            >
              <div className="relative aspect-4/3 bg-frf-cream/50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset.url} alt={asset.filename} className="h-full w-full object-cover" />
              </div>
              <div className="p-3 text-xs">
                <p className="truncate font-semibold text-frf-forest">{asset.filename}</p>
                <div className="mt-1 flex items-center justify-between">
                  <StatusBadge status={asset.status} />
                  <span className="text-[10px] text-frf-forest/60">
                    {asset.usedByProducts.length} product{asset.usedByProducts.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
