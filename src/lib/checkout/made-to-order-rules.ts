export function remainingMadeToOrderCapacity(window: {
  capacity: number;
  reserved: number;
  committed: number;
}): number {
  return Math.max(0, window.capacity - window.reserved - window.committed);
}

export function hasUnharvestedMadeToOrderItem(
  items: ReadonlyArray<{ isMadeToOrder: boolean; batchId: string | null }>,
): boolean {
  return items.some((item) => item.isMadeToOrder && !item.batchId);
}

/**
 * Generates a clean, readable harvest batch code for made-to-order items without duplicating `FRF-`.
 * Example: SKU `FRF-AMBA-DRUM-500G` + `2026-12-25` + `FRF-2026-000002` -> `FRF-AMBA-DRUM-261225-002`.
 */
export function suggestHarvestBatchCode(input: {
  sku: string;
  harvestDateIso: string;
  orderNumber: string;
  itemIndex?: number;
}): string {
  const parts = input.sku
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

  if (parts[0] === 'FRF') {
    parts.shift();
  }
  if (parts.length >= 2 && /^\d/.test(parts[parts.length - 1]!)) {
    parts.pop();
  }

  const stem =
    parts
      .slice(0, 2)
      .map((p) => p.slice(0, 6))
      .join('-') || 'HARV';

  const compactDate = input.harvestDateIso.replace(/-/g, '').slice(2, 8);
  const rawSuffix = input.orderNumber.split('-').pop()?.replace(/[^A-Za-z0-9]/g, '') ?? '001';
  const orderToken = /^\d+$/.test(rawSuffix)
    ? String(Number(rawSuffix)).padStart(3, '0')
    : rawSuffix.toUpperCase().slice(0, 6);
  const lineSuffix = input.itemIndex && input.itemIndex > 0 ? `-${input.itemIndex + 1}` : '';

  return `FRF-${stem}-${compactDate}-${orderToken}${lineSuffix}`;
}
