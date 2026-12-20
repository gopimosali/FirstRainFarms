import crypto from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

export type UploadPurpose = 'product_photo' | 'claim_photo' | 'vendor_kyc' | 'lab_report';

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

export function validateUploadRequest(input: {
  purpose: UploadPurpose;
  contentType: string;
  contentLength: number;
}): { bucket: 'public' | 'private'; extension: string } {
  const mime = input.contentType.toLowerCase().trim();
  const isPublic = input.purpose === 'product_photo' || input.purpose === 'lab_report';
  const allowedMimes =
    input.purpose === 'product_photo' || input.purpose === 'claim_photo'
      ? ALLOWED_IMAGE_MIMES
      : ALLOWED_PRIVATE_DOC_MIMES;

  if (!allowedMimes.has(mime)) {
    throw new Error(`UNSUPPORTED_CONTENT_TYPE:${mime}`);
  }

  const maxBytes = mime === 'application/pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (!Number.isInteger(input.contentLength) || input.contentLength <= 0 || input.contentLength > maxBytes) {
    throw new Error(`INVALID_CONTENT_LENGTH:max=${maxBytes}`);
  }

  const extension = MIME_TO_EXT[mime];
  if (!extension) throw new Error('UNSUPPORTED_EXTENSION');

  return {
    bucket: isPublic ? 'public' : 'private',
    extension,
  };
}

export async function createPresignedUploadUrl(input: {
  purpose: UploadPurpose;
  contentType: string;
  contentLength: number;
}): Promise<{ uploadUrl: string; key: string; publicUrl: string | null }> {
  const { bucket, extension } = validateUploadRequest(input);
  const bucketName =
    bucket === 'public' ? process.env.R2_PUBLIC_BUCKET : process.env.R2_PRIVATE_BUCKET;
  if (!bucketName) throw new Error(`R2_${bucket.toUpperCase()}_BUCKET is not configured`);

  const key = `${input.purpose}/${crypto.randomUUID()}.${extension}`;
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: input.contentType,
    ContentLength: input.contentLength,
  });

  const uploadUrl = await getSignedUrl(getR2Client(), command, { expiresIn: 300 });
  const publicUrl =
    bucket === 'public' && process.env.R2_PUBLIC_CDN_URL
      ? `${process.env.R2_PUBLIC_CDN_URL.replace(/\/$/, '')}/${key}`
      : null;

  return { uploadUrl, key, publicUrl };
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
