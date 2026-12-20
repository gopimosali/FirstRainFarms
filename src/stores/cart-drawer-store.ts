'use client';

import { create } from 'zustand';

export interface CartDrawerItem {
  variant_id: string;
  product_slug: string;
  title: string;
  variant_label: string;
  sku: string;
  image_url: string | null;
  unit_price_paise: number;
  quantity: number;
  is_export_eligible: boolean;
}

interface CartDrawerState {
  is_open: boolean;
  is_syncing: boolean;
  items: CartDrawerItem[];
  gift_mode_draft: boolean;
  gift_message_draft: string;
  openDrawer: () => void;
  closeDrawer: () => void;
  setItems: (items: CartDrawerItem[]) => void;
  setSyncing: (syncing: boolean) => void;
  setGiftMode: (isGift: boolean, message?: string) => void;
  getSubtotalPaise: () => number;
  getTotalQuantity: () => number;
}

/**
 * In-memory only: hydrated from Supabase PostgreSQL `carts` (via HttpOnly frf_guest_cart or Better Auth session).
 * Never persisted to localStorage as authoritative pricing.
 */
export const useCartDrawerStore = create<CartDrawerState>((set, get) => ({
  is_open: false,
  is_syncing: false,
  items: [],
  gift_mode_draft: false,
  gift_message_draft: '',
  openDrawer: () => set({ is_open: true }),
  closeDrawer: () => set({ is_open: false }),
  setItems: (items) => set({ items }),
  setSyncing: (is_syncing) => set({ is_syncing }),
  setGiftMode: (gift_mode_draft, gift_message_draft) =>
    set((state) => ({
      gift_mode_draft,
      gift_message_draft: gift_message_draft ?? state.gift_message_draft,
    })),
  getSubtotalPaise: () =>
    get().items.reduce((sum, item) => sum + item.unit_price_paise * item.quantity, 0),
  getTotalQuantity: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
}));
