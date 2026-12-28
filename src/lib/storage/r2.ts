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
}): Promise<{ uploadUrl: string; quarantineKey: string }> {
  const { extension } = validateUploadRequest(input);
  const privateBucket = process.env.R2_PRIVATE_BUCKET;
  if (!privateBucket) throw new Error('R2_PRIVATE_BUCKET is not configured');

  const quarantineKey = `quarantine/${input.purpose}/${crypto.randomUUID()}.${extension}`;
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
  const publicPrefix =
    input.purpose === 'product_photo'
      ? 'products'
      : input.purpose === 'review_photo'
        ? 'reviews'
        : input.purpose;
  const publicKey = `${publicPrefix}/${crypto.randomUUID()}.${ext}`;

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
