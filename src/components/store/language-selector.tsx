'use client';

import { Check, Languages } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@/lib/i18n/translations';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const language = useDeliveryContextStore((s) => s.language);
  const setLanguage = useDeliveryContextStore((s) => s.setLanguage);

  const activeMeta =
    SUPPORTED_LOCALES.find((l) => l.code === language) ?? SUPPORTED_LOCALES[0]!;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function handleSelect(code: SupportedLocale) {
    setLanguage(code);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select storefront language"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-frf-forest/20 bg-frf-cream-light px-2.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta sm:px-3"
      >
        <Languages className="h-3.5 w-3.5 text-frf-terracotta" />
        <span>{compact ? activeMeta.shortLabel : activeMeta.nativeLabel}</span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Available languages"
          className="absolute right-0 top-12 z-50 w-44 overflow-hidden rounded-2xl border border-frf-forest/15 bg-frf-cream-light py-1.5 shadow-xl"
        >
          {SUPPORTED_LOCALES.map((loc) => {
            const isSelected = loc.code === language;
            return (
              <button
                key={loc.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(loc.code)}
                className={`flex min-h-10 w-full items-center justify-between px-3.5 py-2 text-left text-xs transition-colors ${
                  isSelected
                    ? 'bg-frf-forest/10 font-bold text-frf-forest'
                    : 'text-frf-forest/85 hover:bg-frf-forest/5'
                }`}
              >
                <span>
                  <span className="block text-sm">{loc.nativeLabel}</span>
                  <span className="block text-[10px] text-frf-forest/55">{loc.englishName}</span>
                </span>
                {isSelected && <Check className="h-4 w-4 text-frf-terracotta" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
