export interface CandidateBatch {
  id: string;
  batchCode: string;
  harvestDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  available: number;
  status: 'ACTIVE' | 'DEPLETED' | 'EXPIRED' | 'RECALLED';
}

export interface BatchAllocation {
  batchId: string;
  batchCode: string;
  harvestDate: string;
  expiryDate: string;
  quantity: number;
}

/**
 * Pure FEFO (First Expired, First Out) multi-batch allocator.
 * - Filters out non-ACTIVE batches and batches expiring within minShippableDays.
 * - Splits a single cart line across multiple batches when earliest batch has partial stock.
 * - Returns allocations sorted by batchId ASC so PostgreSQL UPDATE locks never deadlock.
 */
export function allocateFefoBatches(input: {
  batches: CandidateBatch[];
  requestedQuantity: number;
  minShippableDays: number;
  todayIso: string; // YYYY-MM-DD in IST
}): BatchAllocation[] {
  if (!Number.isInteger(input.requestedQuantity) || input.requestedQuantity <= 0) {
    throw new Error('INVALID_QUANTITY');
  }

  const todayMs = Date.parse(`${input.todayIso}T00:00:00Z`);
  const minExpiryMs = todayMs + input.minShippableDays * 24 * 60 * 60 * 1000;

  const eligible = input.batches
    .filter((b) => {
      if (b.status !== 'ACTIVE' || b.available <= 0) return false;
      const expiryMs = Date.parse(`${b.expiryDate}T00:00:00Z`);
      return expiryMs > minExpiryMs;
    })
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.id.localeCompare(b.id));

  let remaining = input.requestedQuantity;
  const allocations: BatchAllocation[] = [];

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.available, remaining);
    allocations.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      harvestDate: batch.harvestDate,
      expiryDate: batch.expiryDate,
      quantity: take,
    });
    remaining -= take;
  }

  if (remaining > 0) {
    throw new Error('OUT_OF_STOCK');
  }

  // Sort by batchId ASC for deterministic PostgreSQL lock ordering (deadlock prevention)
  return allocations.sort((a, b) => a.batchId.localeCompare(b.batchId));
}
