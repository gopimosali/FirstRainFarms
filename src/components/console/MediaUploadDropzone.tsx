'use client';

import { CheckCircle2, CloudUpload, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function MediaUploadDropzone({
  r2Configured,
  canPromotePublic = false,
}: {
  r2Configured: boolean;
  canPromotePublic?: boolean;
}) {
  const router = useRouter();
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusLog, setStatusLog] = useState<Array<{ name: string; ok: boolean; msg: string }>>([]);

  async function processFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    const results: Array<{ name: string; ok: boolean; msg: string }> = [];

    for (const file of list) {
      try {
        const presignRes = await fetch('/api/uploads/presign', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            purpose: 'product_photo',
            content_type: file.type || 'image/webp',
            content_length: file.size,
            original_filename: file.name,
          }),
        });
        const presign = (await presignRes.json().catch(() => ({}))) as {
          upload_id?: string;
          upload_url?: string;
          error?: string;
        };

        if (!presignRes.ok || !presign.upload_url || !presign.upload_id) {
          results.push({
            name: file.name,
            ok: false,
            msg: presign.error ?? 'Could not start upload (check cloud storage settings)',
          });
          continue;
        }

        const putRes = await fetch(presign.upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'image/webp' },
          body: file,
        });

        if (!putRes.ok) {
          results.push({ name: file.name, ok: false, msg: `Upload PUT failed (${putRes.status})` });
          continue;
        }

        const verifyRes = await fetch('/api/uploads/verify', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            upload_id: presign.upload_id,
            promote_to_public: canPromotePublic,
          }),
        });

        if (!verifyRes.ok) {
          const vErr = (await verifyRes.json().catch(() => ({}))) as { error?: string };
          results.push({
            name: file.name,
            ok: false,
            msg: vErr.error ?? 'Photo safety check failed',
          });
          continue;
        }

        results.push({
          name: file.name,
          ok: true,
          msg: canPromotePublic
            ? 'Uploaded and ready to use on your store'
            : 'Uploaded and saved for review',
        });
      } catch {
        results.push({ name: file.name, ok: false, msg: 'Network error during upload' });
      }
    }

    setStatusLog(results);
    setUploading(false);
    if (results.some((r) => r.ok)) {
      router.refresh();
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void processFiles(e.dataTransfer.files);
      }}
      className={`rounded-xl border-2 border-dashed p-5 text-center transition ${
        dragging
          ? 'border-frf-terracotta bg-frf-cream/70'
          : 'border-frf-forest/20 bg-white hover:border-frf-forest/40'
      }`}
    >
      <CloudUpload className="mx-auto h-7 w-7 text-frf-terracotta" />
      <p className="mt-2 text-xs font-bold text-frf-forest">
        Drag &amp; drop WebP / JPEG / PNG images here, or browse files
      </p>
      <p className="mt-0.5 text-[11px] text-frf-forest/65">
        {r2Configured
          ? 'Upload JPG, PNG, or WebP photos — they are automatically checked for safety and ready to use across your store.'
          : 'Cloudflare R2 API keys (R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY) are not configured yet — local WebP catalog assets below remain fully selectable.'}
      </p>

      <label className="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta">
        {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {uploading ? 'Uploading & Verifying…' : 'Select Multiple Images'}
        <input
          type="file"
          multiple
          accept="image/webp,image/jpeg,image/png"
          disabled={uploading}
          onChange={(e) => {
            if (e.target.files) void processFiles(e.target.files);
          }}
          className="hidden"
        />
      </label>

      {statusLog.length > 0 && (
        <ul className="mx-auto mt-3 max-w-lg space-y-1 text-left text-[11px]">
          {statusLog.map((item, idx) => (
            <li
              key={`${item.name}-${idx}`}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 ${
                item.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
              }`}
            >
              {item.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
              <span className="font-semibold">{item.name}:</span> {item.msg}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
