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
