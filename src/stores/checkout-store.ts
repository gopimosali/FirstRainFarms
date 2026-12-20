'use client';

import { create } from 'zustand';

interface CheckoutState {
  idempotency_key: string;
  selected_address_id: string | null;
  apply_wallet: boolean;
  ddu_acknowledged: boolean;
  turnstile_token: string | null;
  razorpay_modal_open: boolean;
  rotateIdempotencyKey: () => void;
  setSelectedAddressId: (id: string | null) => void;
  setApplyWallet: (apply: boolean) => void;
  setDduAcknowledged: (ack: boolean) => void;
  setTurnstileToken: (token: string | null) => void;
  setRazorpayModalOpen: (open: boolean) => void;
  resetCheckout: () => void;
}

function generateKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `frf_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Strictly in-memory checkout draft state. NEVER persisted to localStorage.
 */
export const useCheckoutStore = create<CheckoutState>((set) => ({
  idempotency_key: generateKey(),
  selected_address_id: null,
  apply_wallet: false,
  ddu_acknowledged: false,
  turnstile_token: null,
  razorpay_modal_open: false,
  rotateIdempotencyKey: () => set({ idempotency_key: generateKey() }),
  setSelectedAddressId: (selected_address_id) => set({ selected_address_id }),
  setApplyWallet: (apply_wallet) => set({ apply_wallet }),
  setDduAcknowledged: (ddu_acknowledged) => set({ ddu_acknowledged }),
  setTurnstileToken: (turnstile_token) => set({ turnstile_token }),
  setRazorpayModalOpen: (razorpay_modal_open) => set({ razorpay_modal_open }),
  resetCheckout: () =>
    set({
      idempotency_key: generateKey(),
      apply_wallet: false,
      ddu_acknowledged: false,
      turnstile_token: null,
      razorpay_modal_open: false,
    }),
}));
