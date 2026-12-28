'use client';

import { Star } from 'lucide-react';
import { useState } from 'react';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Below expectations',
  3: 'Good harvest',
  4: 'Loved it',
  5: 'Exceptional harvest',
};

export function StarRatingDisplay({
  rating,
  size = 'sm',
  showNumeric = false,
}: {
  rating: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showNumeric?: boolean;
}) {
  const rounded = Math.round(rating * 2) / 2;
  const iconClass =
    size === 'xs'
      ? 'h-3 w-3'
      : size === 'sm'
        ? 'h-3.5 w-3.5'
        : size === 'lg'
          ? 'h-5 w-5'
          : 'h-4 w-4';

  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating.toFixed(1)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(rounded);
        return (
          <Star
            key={star}
            className={`${iconClass} ${
              filled
                ? 'fill-frf-ochre text-frf-ochre'
                : 'fill-frf-forest/8 text-frf-forest/20'
            }`}
          />
        );
      })}
      {showNumeric && (
        <span className="ml-1 font-semibold tabular-nums text-frf-forest">
          {rating.toFixed(1)}
        </span>
      )}
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  const [hoverValue, setHoverValue] = useState<number | null>(null);
  const displayValue = hoverValue ?? value;

  return (
    <div className="space-y-1.5">
      <div
        role="radiogroup"
        aria-label="Select star rating from 1 to 5"
        className="inline-flex items-center gap-1"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= displayValue;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star === 1 ? '' : 's'} — ${RATING_LABELS[star]}`}
              disabled={disabled}
              onMouseEnter={() => setHoverValue(star)}
              onMouseLeave={() => setHoverValue(null)}
              onClick={() => onChange(star)}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-transparent transition-transform hover:scale-105 focus:border-frf-terracotta focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Star
                className={`h-7 w-7 transition-colors ${
                  active
                    ? 'fill-frf-ochre text-frf-ochre'
                    : 'fill-frf-cream text-frf-forest/25 hover:text-frf-ochre/70'
                }`}
              />
            </button>
          );
        })}
      </div>
      {displayValue >= 1 && displayValue <= 5 && (
        <p className="text-xs font-semibold text-frf-terracotta">
          {displayValue}/5 · {RATING_LABELS[displayValue]}
        </p>
      )}
    </div>
  );
}
