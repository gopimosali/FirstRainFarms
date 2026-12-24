'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

export interface BrandColorToken {
  name: string;
  role: string;
  hex: string;
  rgb: string;
  cssVar: string;
  usage: string;
  swatchClass: string;
  lightText?: boolean;
}

const CSS_TOKENS_SNIPPET = `:root {
  --frf-cream: #F4EEE1;
  --frf-forest: #1E3F32;
  --frf-terracotta: #A65A38;
  --frf-sage: #6E8473;
  --frf-ochre: #C98A4B;

  --font-heading: 'Libre Baskerville', Georgia, serif;
  --font-body: 'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-accent: 'Lora', Georgia, serif;
}`;

export function CopySnippetButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied',
  className = '',
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 py-1.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta ${className}`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-frf-sage" />
          {copiedLabel}
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          {label}
        </>
      )}
    </button>
  );
}

export function BrandColorPalette({ colors }: { colors: BrandColorToken[] }) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  async function copyHex(hex: string) {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      window.setTimeout(() => {
        setCopiedHex((prev) => (prev === hex ? null : prev));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {colors.map((color) => {
          const isCopied = copiedHex === color.hex;
          return (
            <button
              key={color.hex}
              type="button"
              onClick={() => copyHex(color.hex)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-frf-forest/12 bg-white text-left shadow-2xs transition-all hover:border-frf-terracotta/50 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-frf-terracotta"
            >
              <div
                className={`relative flex h-28 w-full items-end justify-between p-3.5 ${color.swatchClass}`}
              >
                <span
                  className={`font-mono text-xs font-bold tracking-wider ${
                    color.lightText ? 'text-frf-cream' : 'text-frf-forest'
                  }`}
                >
                  {color.hex}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-xs transition-opacity ${
                    color.lightText
                      ? 'bg-white/15 text-frf-cream'
                      : 'bg-frf-forest/10 text-frf-forest'
                  }`}
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3 w-3" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-3.5">
                <p className="font-heading text-sm font-bold text-frf-forest">{color.name}</p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-frf-terracotta">
                  {color.role}
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-frf-forest/65">{color.rgb}</p>
                <p className="font-mono text-[11px] text-frf-forest/55">{color.cssVar}</p>
                <p className="mt-2 text-xs leading-relaxed text-frf-forest/75">{color.usage}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-frf-forest/12 bg-frf-cream/55 px-4 py-3 text-xs text-frf-forest/80">
        <span>
          Click any swatch to copy its hex value, or copy the complete CSS custom properties block.
        </span>
        <CopySnippetButton
          value={CSS_TOKENS_SNIPPET}
          label="Copy CSS :root Tokens"
          copiedLabel="CSS Tokens Copied"
        />
      </div>
    </div>
  );
}
