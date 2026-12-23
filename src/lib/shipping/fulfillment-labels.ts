export type FulfillmentModeCode = 'HUB_CONSOLIDATED' | 'VENDOR_DIRECT' | 'LOCAL_DELIVERY';

export const FULFILLMENT_MODE_LABELS: Record<FulfillmentModeCode, string> = {
  HUB_CONSOLIDATED: 'Packed & Shipped by First Rain',
  VENDOR_DIRECT: 'Shipped Directly by Producer',
  LOCAL_DELIVERY: 'Local Fresh Delivery',
};

export const FULFILLMENT_MODE_OPTIONS: ReadonlyArray<{
  value: FulfillmentModeCode;
  label: string;
  createLabel: string;
}> = [
  {
    value: 'HUB_CONSOLIDATED',
    label: 'Packed & Shipped by First Rain',
    createLabel: 'Packed & Shipped by First Rain (Recommended)',
  },
  {
    value: 'VENDOR_DIRECT',
    label: 'Shipped Directly by Producer',
    createLabel: 'Shipped Directly by Producer',
  },
  {
    value: 'LOCAL_DELIVERY',
    label: 'Local Fresh Delivery',
    createLabel: 'Local Fresh Delivery Only',
  },
];

export function formatFulfillmentMode(mode: string | null | undefined): string {
  if (!mode) return '—';
  return FULFILLMENT_MODE_LABELS[mode as FulfillmentModeCode] ?? mode;
}
