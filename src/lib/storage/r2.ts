import crypto from 'node:crypto';
import {
  CopyObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// NEVER allow image/svg+xml from vendors or customers (XSS risk on CDN domain)
export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ALLOWED_PRIVATE_DOC_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export type UploadPurpose =
  | 'product_photo'
  | 'claim_photo'
  | 'review_photo'
  | 'vendor_kyc'
  | 'lab_report';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const SAFE_RELATIVE_KEY_RE =
  /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/;

/**
 * Sanitizes a user/editor-supplied label (product slug, asset action, or filename stem)
 * into a URL-safe lowercase hyphenated segment for R2 keys.
 */
export function sanitizeR2KeySegment(raw: string | undefined | null, maxLen = 48): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

function stripFilenameExtension(filename: string | undefined | null): string {
  if (!filename) return '';
  const base = filename.split(/[\\/]/).pop() ?? filename;
  return base.replace(/\.[^.]+$/, '');
}

/**
 * Builds a collision-resistant quarantine object key.
 * - For catalog/editorial uploads (`product_photo`, `lab_report`), preserves product slug
 *   and action (e.g. `hero-1`, `photo-2`, `timeline-1`) or sanitized filename stem plus a
 *   short 8-char random hex suffix so CDN/media filenames remain readable and SEO-friendly.
 * - For customer/KYC private uploads (`review_photo`, `claim_photo`, `vendor_kyc`), ALWAYS
 *   uses a random UUID so personal filenames never leak into storage keys or URLs.
 */
export function buildQuarantineObjectKey(input: {
  purpose: UploadPurpose;
  extension: string;
  productSlug?: string;
  assetAction?: string;
  originalFilename?: string;
  randomSuffix?: string;
}): string {
  if (input.purpose !== 'product_photo' && input.purpose !== 'lab_report') {
    return `quarantine/${input.purpose}/${crypto.randomUUID()}.${input.extension}`;
  }

  const suffix =
    sanitizeR2KeySegment(input.randomSuffix, 16) || crypto.randomBytes(4).toString('hex');
  const safeSlug = sanitizeR2KeySegment(input.productSlug, 48);
  const safeAction = sanitizeR2KeySegment(input.assetAction, 32);
  const safeOriginal = sanitizeR2KeySegment(stripFilenameExtension(input.originalFilename), 60);

  if (safeSlug) {
    const actionPart =
      safeAction ||
      (safeOriginal && safeOriginal !== safeSlug ? safeOriginal.slice(0, 32).replace(/-+$/g, '') : 'photo');
    return `quarantine/${input.purpose}/${safeSlug}/${safeSlug}-${actionPart}-${suffix}.${input.extension}`;
  }

  if (safeOriginal || safeAction) {
    const stem = [safeOriginal, safeAction]
      .filter(Boolean)
      .join('-')
      .slice(0, 64)
      .replace(/-+$/g, '');
    if (stem) {
      return `quarantine/${input.purpose}/${stem}-${suffix}.${input.extension}`;
    }
  }

  return `quarantine/${input.purpose}/${crypto.randomUUID()}.${input.extension}`;
}

/**
 * Derives the public CDN key from a verified quarantine key, preserving descriptive
 * `product_slug/product-slug-action-<hex>` naming while always using the magic-byte-verified
 * file extension.
 */
export function buildPublicObjectKeyFromQuarantine(input: {
  quarantineKey: string;
  purpose: 'product_photo' | 'review_photo' | 'lab_report';
  extension: string;
}): string {
  const publicPrefix =
    input.purpose === 'product_photo'
      ? 'products'
      : input.purpose === 'review_photo'
        ? 'reviews'
        : input.purpose;

  if (input.purpose === 'review_photo') {
    return `${publicPrefix}/${crypto.randomUUID()}.${input.extension}`;
  }

  const expectedPrefix = `quarantine/${input.purpose}/`;
  if (input.quarantineKey.startsWith(expectedPrefix)) {
    const relative = input.quarantineKey.slice(expectedPrefix.length);
    const relativeWithoutExt = relative.replace(/\.[a-z0-9]+$/i, '');
    if (
      relativeWithoutExt.length > 0 &&
      relativeWithoutExt.length <= 160 &&
      SAFE_RELATIVE_KEY_RE.test(relativeWithoutExt)
    ) {
      return `${publicPrefix}/${relativeWithoutExt}.${input.extension}`;
    }
  }

  return `${publicPrefix}/${crypto.randomUUID()}.${input.extension}`;
}

let cachedR2: S3Client | undefined;

function getR2Client(): S3Client {
  if (cachedR2) return cachedR2;
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Cloudflare R2 credentials are not configured');
  }

  cachedR2 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  return cachedR2;
}

/**
 * S8: Sniffs actual file magic bytes so client-supplied Content-Type headers are never trusted.
 */
export function verifyFileMagicBytes(bytes: Uint8Array, expectedMime: string): boolean {
  if (bytes.length < 12) return false;
  switch (expectedMime.toLowerCase().trim()) {
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png':
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case 'image/webp':
      return (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case 'application/pdf':
      return (
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46 &&
        bytes[4] === 0x2d
      );
    default:
      return false;
  }
}

export function validateUploadRequest(input: {
  purpose: UploadPurpose;
  contentType: string;
  contentLength: number;
}): { bucket: 'private'; targetBucketAfterApproval: 'public' | 'private'; extension: string } {
  const mime = input.contentType.toLowerCase().trim();
  const allowedMimes =
    input.purpose === 'product_photo' ||
    input.purpose === 'claim_photo' ||
    input.purpose === 'review_photo'
      ? ALLOWED_IMAGE_MIMES
      : ALLOWED_PRIVATE_DOC_MIMES;

  if (!allowedMimes.has(mime)) {
    throw new Error(`UNSUPPORTED_CONTENT_TYPE:${mime}`);
  }

  const maxBytes = mime === 'application/pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (
    !Number.isInteger(input.contentLength) ||
    input.contentLength <= 0 ||
    input.contentLength > maxBytes
  ) {
    throw new Error(`INVALID_CONTENT_LENGTH:max=${maxBytes}`);
  }

  const extension = MIME_TO_EXT[mime];
  if (!extension) throw new Error('UNSUPPORTED_EXTENSION');

  // S8: ALL user & vendor uploads enter private quarantine first; public assets are promoted only after verification/approval
  const targetBucketAfterApproval =
    input.purpose === 'product_photo' ||
    input.purpose === 'review_photo' ||
    input.purpose === 'lab_report'
      ? 'public'
      : 'private';

  return {
    bucket: 'private',
    targetBucketAfterApproval,
    extension,
  };
}

export async function createQuarantinePresignedUploadUrl(input: {
  purpose: UploadPurpose;
  contentType: string;
  contentLength: number;
  productSlug?: string;
  assetAction?: string;
  originalFilename?: string;
}): Promise<{ uploadUrl: string; quarantineKey: string }> {
  const { extension } = validateUploadRequest(input);
  const privateBucket = process.env.R2_PRIVATE_BUCKET;
  if (!privateBucket) throw new Error('R2_PRIVATE_BUCKET is not configured');

  const quarantineKey = buildQuarantineObjectKey({
    purpose: input.purpose,
    extension,
    productSlug: input.productSlug,
    assetAction: input.assetAction,
    originalFilename: input.originalFilename,
  });
  const command = new PutObjectCommand({
    Bucket: privateBucket,
    Key: quarantineKey,
    ContentType: input.contentType,
    ContentLength: input.contentLength,
  });

  const uploadUrl = await getSignedUrl(getR2Client(), command, { expiresIn: 300 });
  return { uploadUrl, quarantineKey };
}

/**
 * Promotes an approved & magic-byte-verified quarantine object to the public CDN bucket (S8).
 */
export async function promoteQuarantineObjectToPublic(input: {
  quarantineKey: string;
  purpose: 'product_photo' | 'review_photo' | 'lab_report';
  expectedMime: string;
}): Promise<{ publicKey: string; publicUrl: string | null; sha256Hex: string }> {
  const privateBucket = process.env.R2_PRIVATE_BUCKET;
  const publicBucket = process.env.R2_PUBLIC_BUCKET;
  if (!privateBucket || !publicBucket) {
    throw new Error('R2_PRIVATE_BUCKET and R2_PUBLIC_BUCKET are required');
  }

  const r2 = getR2Client();
  const obj = await r2.send(
    new GetObjectCommand({ Bucket: privateBucket, Key: input.quarantineKey }),
  );
  const bytes = await obj.Body?.transformToByteArray();
  if (!bytes || !verifyFileMagicBytes(bytes, input.expectedMime)) {
    throw new Error('MAGIC_BYTE_VERIFICATION_FAILED');
  }

  const sha256Hex = crypto.createHash('sha256').update(bytes).digest('hex');
  const ext = MIME_TO_EXT[input.expectedMime.toLowerCase()] ?? 'bin';
  const publicKey = buildPublicObjectKeyFromQuarantine({
    quarantineKey: input.quarantineKey,
    purpose: input.purpose,
    extension: ext,
  });

  await r2.send(
    new CopyObjectCommand({
      Bucket: publicBucket,
      CopySource: `${privateBucket}/${input.quarantineKey}`,
      Key: publicKey,
      ContentType: input.expectedMime,
      CacheControl: 'public, max-age=31536000, immutable',
      MetadataDirective: 'REPLACE',
    }),
  );

  const publicUrl = process.env.R2_PUBLIC_CDN_URL
    ? `${process.env.R2_PUBLIC_CDN_URL.replace(/\/$/, '')}/${publicKey}`
    : null;

  return { publicKey, publicUrl, sha256Hex };
}

/**
 * Verifies magic bytes & computes SHA-256 for private-only uploads (`claim_photo`, `vendor_kyc`)
 * without copying them to the public bucket.
 */
export async function verifyPrivateQuarantineObject(input: {
  quarantineKey: string;
  expectedMime: string;
}): Promise<{ sha256Hex: string; byteLength: number }> {
  const privateBucket = process.env.R2_PRIVATE_BUCKET;
  if (!privateBucket) {
    throw new Error('R2_PRIVATE_BUCKET is required');
  }
  const r2 = getR2Client();
  const obj = await r2.send(
    new GetObjectCommand({ Bucket: privateBucket, Key: input.quarantineKey }),
  );
  const bytes = await obj.Body?.transformToByteArray();
  if (!bytes || !verifyFileMagicBytes(bytes, input.expectedMime)) {
    throw new Error('MAGIC_BYTE_VERIFICATION_FAILED');
  }
  const sha256Hex = crypto.createHash('sha256').update(bytes).digest('hex');
  return { sha256Hex, byteLength: bytes.byteLength };
}

/**
 * Persists a generated statutory invoice/credit-note document directly into the private R2 bucket.
 */
export async function putPrivateDocumentBuffer(input: {
  r2Key: string;
  contentType: string;
  body: Buffer | Uint8Array | string;
}): Promise<boolean> {
  const privateBucket = process.env.R2_PRIVATE_BUCKET;
  if (
    !privateBucket ||
    !process.env.R2_ACCOUNT_ID ||
    !process.env.R2_ACCESS_KEY_ID ||
    !process.env.R2_SECRET_ACCESS_KEY
  ) {
    return false;
  }
  const r2 = getR2Client();
  await r2.send(
    new PutObjectCommand({
      Bucket: privateBucket,
      Key: input.r2Key,
      Body: input.body,
      ContentType: input.contentType,
    }),
  );
  return true;
}

export async function createPresignedReadUrl(
  r2Key: string,
  options?: { asAttachmentFilename?: string },
): Promise<string> {
  const bucketName = process.env.R2_PRIVATE_BUCKET;
  if (!bucketName) throw new Error('R2_PRIVATE_BUCKET is not configured');

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: r2Key,
    ResponseContentDisposition: options?.asAttachmentFilename
      ? `attachment; filename="${options.asAttachmentFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
      : undefined,
  });

  return getSignedUrl(getR2Client(), command, { expiresIn: 300 });
}
