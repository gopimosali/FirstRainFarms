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
  max_available?: number;
  is_export_eligible: boolean;
  is_made_to_order?: boolean;
  made_to_order_dispatch_days?: number;
}

export interface CartUpsellItem {
  variant_id: string;
  product_slug: string;
  title: string;
  variant_label: string;
  sku: string;
  image_url: string | null;
  unit_price_paise: number;
  max_available: number;
  is_export_eligible: boolean;
  is_made_to_order?: boolean;
  made_to_order_dispatch_days?: number;
}

interface CartDrawerState {
  is_open: boolean;
  is_syncing: boolean;
  has_hydrated: boolean;
  items: CartDrawerItem[];
  upsells: CartUpsellItem[];
  gift_mode_draft: boolean;
  gift_message_draft: string;
  openDrawer: () => void;
  closeDrawer: () => void;
  setItems: (items: CartDrawerItem[]) => void;
  setUpsells: (upsells: CartUpsellItem[]) => void;
  setSyncing: (syncing: boolean) => void;
  setGiftMode: (isGift: boolean, message?: string) => void;
  hydrateFromServer: (options?: { force?: boolean }) => Promise<void>;
  addItemToServer: (input: { variant_id?: string; sku?: string; quantity?: number }) => Promise<void>;
  setItemQtyOnServer: (variantId: string, quantity: number) => Promise<void>;
  clearCartOnServer: () => Promise<void>;
  getSubtotalPaise: () => number;
  getTotalQuantity: () => number;
}

/**
 * In-memory UI mirror hydrated from PostgreSQL `carts` via HttpOnly `frf_guest_cart` cookie
 * or Better Auth session (F7). Never trusts localStorage for prices or stock.
 */
export const useCartDrawerStore = create<CartDrawerState>((set, get) => ({
  is_open: false,
  is_syncing: false,
  has_hydrated: false,
  items: [],
  upsells: [],
  gift_mode_draft: false,
  gift_message_draft: '',
  openDrawer: () => set({ is_open: true }),
  closeDrawer: () => set({ is_open: false }),
  setItems: (items) => set({ items }),
  setUpsells: (upsells) => set({ upsells }),
  setSyncing: (is_syncing) => set({ is_syncing }),
  setGiftMode: (gift_mode_draft, gift_message_draft) =>
    set((state) => ({
      gift_mode_draft,
      gift_message_draft: gift_message_draft ?? state.gift_message_draft,
    })),

  hydrateFromServer: async (options) => {
    if (get().is_syncing && !options?.force) return;
    set({ is_syncing: true });
    try {
      const res = await fetch('/api/cart', { credentials: 'include', cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: CartDrawerItem[];
          upsells?: CartUpsellItem[];
        };
        set({
          items: data.items ?? [],
          upsells: data.upsells ?? [],
          has_hydrated: true,
        });
      }
    } finally {
      set({ is_syncing: false });
    }
  },

  addItemToServer: async (input) => {
    set({ is_syncing: true });
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_item',
          variant_id: input.variant_id,
          sku: input.sku,
          quantity: input.quantity ?? 1,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: CartDrawerItem[];
          upsells?: CartUpsellItem[];
        };
        set({ items: data.items ?? [], upsells: data.upsells ?? [], has_hydrated: true });
      }
    } finally {
      set({ is_syncing: false });
    }
  },

  setItemQtyOnServer: async (variantId, quantity) => {
    set({ is_syncing: true });
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: quantity <= 0 ? 'remove_item' : 'set_item',
          variant_id: variantId,
          quantity: Math.max(0, quantity),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: CartDrawerItem[];
          upsells?: CartUpsellItem[];
        };
        set({ items: data.items ?? [], upsells: data.upsells ?? [], has_hydrated: true });
      }
    } finally {
      set({ is_syncing: false });
    }
  },

  clearCartOnServer: async () => {
    set({ is_syncing: true });
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { upsells?: CartUpsellItem[] };
        set({ items: [], upsells: data.upsells ?? [] });
      }
    } finally {
      set({ is_syncing: false });
    }
  },

  getSubtotalPaise: () =>
    get().items.reduce((sum, item) => sum + item.unit_price_paise * item.quantity, 0),
  getTotalQuantity: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
}));
