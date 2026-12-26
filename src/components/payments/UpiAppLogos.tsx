'use client';

interface UpiAppLogosProps {
  compact?: boolean;
}

/**
 * Crisp, zero-network inline vector logo badges for Indian UPI apps
 * (GPay, PhonePe, Paytm, BHIM, and UPI) rendered in clean pill cards.
 */
export function UpiAppLogos({ compact = false }: UpiAppLogosProps) {
  const pillClass = compact
    ? 'inline-flex h-7 items-center gap-1.5 rounded-lg border border-frf-forest/12 bg-white px-2.5 shadow-2xs'
    : 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-frf-forest/12 bg-white px-3 shadow-2xs';

  return (
    <div
      aria-label="Accepted UPI apps: Google Pay, PhonePe, Paytm, BHIM, and any UPI app"
      className="flex flex-wrap items-center justify-center gap-2"
    >
      {/* Google Pay */}
      <span className={pillClass} title="Google Pay (GPay)">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.11z"
          />
          <path
            fill="#EA4335"
            d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77z"
          />
        </svg>
        <span className="text-[11px] font-semibold tracking-tight text-stone-700">GPay</span>
      </span>

      {/* PhonePe */}
      <span className={pillClass} title="PhonePe">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#5F259F" />
          <text
            x="12"
            y="16.2"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="12.5"
            fontWeight="700"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            पे
          </text>
        </svg>
        <span className="text-[11px] font-bold tracking-tight text-[#5F259F]">PhonePe</span>
      </span>

      {/* Paytm */}
      <span className={pillClass} title="Paytm">
        <span className="inline-flex items-baseline text-[12px] font-extrabold tracking-tight leading-none">
          <span className="text-[#002970]">Pay</span>
          <span className="text-[#00BAF2]">tm</span>
        </span>
      </span>

      {/* BHIM */}
      <span className={pillClass} title="BHIM UPI">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <polygon points="5,3 14,12 5,21 9.5,21 18.5,12 9.5,3" fill="#008940" />
          <polygon points="10.5,3 19.5,12 10.5,21 15,21 24,12 15,3" fill="#F37021" opacity="0.92" />
        </svg>
        <span className="text-[11px] font-extrabold tracking-wide text-stone-800">BHIM</span>
      </span>

      {/* Any UPI App */}
      <span className={pillClass} title="Any UPI App">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <polygon points="4,4 13,12 4,20 8.5,20 17.5,12 8.5,4" fill="#097939" />
          <polygon points="10,4 19,12 10,20 14.5,20 23.5,12 14.5,4" fill="#F37021" />
        </svg>
        <span className="text-[11px] font-bold italic tracking-tight text-frf-forest">
          Any UPI App
        </span>
      </span>
    </div>
  );
}
