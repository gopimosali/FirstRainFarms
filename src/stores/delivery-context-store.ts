'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type SupportedLocale } from '@/lib/i18n/translations';

export type PresentmentCurrency = 'INR' | 'USD' | 'GBP' | 'AED' | 'CAD' | 'AUD' | 'EUR';

interface DeliveryContextState {
  destination_country_code: string;
  delivery_pincode: string | null;
  presentment_currency: PresentmentCurrency;
  language: SupportedLocale;
  is_location_modal_open: boolean;
  setDeliveryLocation: (input: {
    destination_country_code: string;
    delivery_pincode?: string | null;
    presentment_currency?: PresentmentCurrency;
  }) => void;
  setLanguage: (language: SupportedLocale) => void;
  setLocationModalOpen: (open: boolean) => void;
}

const COUNTRY_DEFAULT_CURRENCY: Record<string, PresentmentCurrency> = {
  IN: 'INR',
  US: 'USD',
  GB: 'GBP',
  AE: 'AED',
  CA: 'CAD',
  AU: 'AUD',
};

/**
 * Selectively persists ONLY non-sensitive delivery UX preferences to localStorage.
 * NEVER store auth tokens, PII, or payment data here.
 */
export const useDeliveryContextStore = create<DeliveryContextState>()(
  persist(
    (set) => ({
      destination_country_code: 'IN',
      delivery_pincode: null,
      presentment_currency: 'INR',
      language: 'en',
      is_location_modal_open: false,
      setDeliveryLocation: ({
        destination_country_code,
        delivery_pincode = null,
        presentment_currency,
      }) => {
        const code = destination_country_code.toUpperCase();
        set({
          destination_country_code: code,
          delivery_pincode: code === 'IN' ? delivery_pincode : null,
          presentment_currency: presentment_currency ?? COUNTRY_DEFAULT_CURRENCY[code] ?? 'USD',
        });
      },
      setLanguage: (language) => set({ language }),
      setLocationModalOpen: (is_location_modal_open) => set({ is_location_modal_open }),
    }),
    {
      name: 'frf_delivery_context',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        destination_country_code: state.destination_country_code,
        delivery_pincode: state.delivery_pincode,
        presentment_currency: state.presentment_currency,
        language: state.language,
      }),
    },
  ),
);
