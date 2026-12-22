'use client';

import { ArrowLeft, ArrowRight, Check, ImagePlus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';

export interface MediaOption {
  url: string;
  filename: string;
  altText?: string;
}

export function ProductMediaGalleryField({
  initialImages,
  libraryOptions,
  inputName = 'image_urls_json',
}: {
  initialImages: string[];
  libraryOptions: MediaOption[];
  inputName?: string;
}) {
  const [images, setImages] = useState<string[]>(initialImages);
  const [customUrl, setCustomUrl] = useState('');
  const [showLibrary, setShowLibrary] = useState(false);
  const [search, setSearch] = useState('');

  function addImage(url: string) {
    const clean = url.trim();
    if (!clean || images.includes(clean)) return;
    setImages((prev) => [...prev, clean]);
  }

  function removeImage(url: string) {
    setImages((prev) => prev.filter((item) => item !== url));
  }

  function makePrimary(idx: number) {
    if (idx === 0) return;
    setImages((prev) => {
      const next = [...prev];
      const [picked] = next.splice(idx, 1);
      if (!picked) return prev;
      return [picked, ...next];
    });
  }

  function moveImage(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const temp = next[idx]!;
      next[idx] = next[target]!;
      next[target] = temp;
      return next;
    });
  }

  const filteredLibrary = libraryOptions.filter(
    (opt) =>
      !search.trim() ||
      opt.filename.toLowerCase().includes(search.toLowerCase()) ||
      opt.url.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <input type="hidden" name={inputName} value={JSON.stringify(images)} />

      {/* Selected Gallery Strip */}
      {images.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          {images.map((url, idx) => (
            <div
              key={url}
              className={`overflow-hidden rounded-xl border bg-white ${
                idx === 0 ? 'border-frf-forest ring-2 ring-frf-forest/15' : 'border-frf-forest/15'
              }`}
            >
              <div className="relative aspect-4/3 bg-frf-cream/50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="h-full w-full object-cover" />
                {idx === 0 && (
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-frf-forest px-2 py-0.5 text-[10px] font-bold text-frf-ochre">
                    <Star className="h-3 w-3 fill-current" /> Primary
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 border-t border-frf-forest/10 px-2 py-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveImage(idx, -1)}
                    title="Move left"
                    className="rounded p-1 text-frf-forest/70 hover:bg-frf-cream disabled:opacity-30"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === images.length - 1}
                    onClick={() => moveImage(idx, 1)}
                    title="Move right"
                    className="rounded p-1 text-frf-forest/70 hover:bg-frf-cream disabled:opacity-30"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {idx !== 0 && (
                    <button
                      type="button"
                      onClick={() => makePrimary(idx)}
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-frf-forest hover:bg-frf-cream"
                    >
                      Set Primary
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeImage(url)}
                  title="Remove from product"
                  className="rounded p-1 text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-frf-forest/20 bg-frf-cream/35 p-6 text-center text-xs text-frf-forest/65">
          No images selected yet. Choose from the centralized Media Library below or paste an asset
          URL.
        </div>
      )}

      {/* Controls: Open Inline Library Picker + Paste URL */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowLibrary((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/25 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
        >
          <ImagePlus className="h-4 w-4 text-frf-terracotta" />
          {showLibrary ? 'Hide Media Library Picker' : 'Select from Media Library'}
        </button>

        <div className="flex min-w-60 flex-1 items-center gap-1.5">
          <input
            type="text"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="Or add image path / CDN URL (e.g. /products/cow-ghee-500ml.webp)"
            className="h-9 flex-1 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              addImage(customUrl);
              setCustomUrl('');
            }}
            className="h-9 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Add URL
          </button>
        </div>
      </div>

      {/* Inline Media Library Grid (no popup modal!) */}
      {showLibrary && (
        <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/30 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-frf-forest">
              Centralized Media Library ({filteredLibrary.length} assets)
            </p>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter assets by filename..."
              className="h-8 w-56 rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs"
            />
          </div>
          <div className="grid max-h-72 grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-4 lg:grid-cols-6">
            {filteredLibrary.map((opt) => {
              const selected = images.includes(opt.url);
              return (
                <button
                  key={opt.url}
                  type="button"
                  onClick={() => (selected ? removeImage(opt.url) : addImage(opt.url))}
                  className={`group overflow-hidden rounded-lg border text-left transition ${
                    selected
                      ? 'border-frf-forest ring-2 ring-frf-forest/30'
                      : 'border-frf-forest/15 bg-white hover:border-frf-terracotta'
                  }`}
                >
                  <div className="relative aspect-square bg-frf-cream/50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={opt.url} alt={opt.altText ?? opt.filename} className="h-full w-full object-cover" />
                    {selected && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-frf-forest text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <p className="truncate px-1.5 py-1 text-[10px] font-medium text-frf-forest">
                    {opt.filename}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
