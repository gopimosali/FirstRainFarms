'use client';

import { CheckCircle2, Eye, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { bulkUpdateProductsStatusAction } from '@/app/(admin)/admin/catalog-actions';
import { StatusBadge } from '@/components/console/ConsolePrimitives';
import { formatInrFromPaise } from '@/lib/tax/gst';

export interface ProductListRow {
  id: string;
  title: string;
  slug: string;
  primaryImage: string | null;
  categoryName: string;
  vendorName: string;
  primarySku: string;
  variantCount: number;
  minSalePricePaise: number | null;
  minMrpPaise: number | null;
  totalAvailableStock: number;
  approvalStatus: string;
  isExportEligible: boolean;
  updatedAtIso: string;
}

export function BulkProductsTable({
  rows,
  canApprove,
  basePath = '/admin/products',
}: {
  rows: ProductListRow[];
  canApprove: boolean;
  basePath?: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);

  const allSelected = rows.length > 0 && selected.length === rows.length;

  function toggleAll() {
    setSelected(allSelected ? [] : rows.map((r) => r.id));
  }

  function toggleOne(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="space-y-3">
      {canApprove && selected.length > 0 && (
        <form
          action={bulkUpdateProductsStatusAction}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-frf-forest/20 bg-frf-forest px-4 py-2.5 text-xs text-frf-cream"
        >
          {selected.map((id) => (
            <input key={id} type="hidden" name="product_ids" value={id} />
          ))}
          <span className="font-semibold">
            <CheckCircle2 className="mr-1.5 inline h-4 w-4 text-frf-ochre" />
            {selected.length} product{selected.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="submit"
              name="next_status"
              value="APPROVED"
              className="rounded-md bg-frf-ochre px-3 py-1 font-semibold text-frf-forest hover:bg-white"
            >
              Bulk Publish / Approve
            </button>
            <button
              type="submit"
              name="next_status"
              value="DRAFT"
              className="rounded-md bg-white/15 px-3 py-1 font-semibold text-white hover:bg-white/25"
            >
              Move to Draft
            </button>
            <button
              type="submit"
              name="next_status"
              value="REJECTED"
              className="rounded-md bg-rose-600/90 px-3 py-1 font-semibold text-white hover:bg-rose-600"
            >
              Reject
            </button>
            <button
              type="submit"
              name="next_status"
              value="ARCHIVED"
              className="rounded-md border border-white/25 px-3 py-1 font-semibold text-frf-cream hover:bg-white/10"
            >
              Archive
            </button>
            <button
              type="button"
              onClick={() => setSelected([])}
              className="ml-1 text-[11px] text-frf-cream/75 underline"
            >
              Clear
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
            <tr>
              {canApprove && (
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Select all products"
                    className="h-3.5 w-3.5 accent-frf-forest"
                  />
                </th>
              )}
              <th className="px-3 py-2.5">Product</th>
              <th className="px-3 py-2.5">SKU / Variants</th>
              <th className="px-3 py-2.5">Category &amp; Producer</th>
              <th className="px-3 py-2.5 text-right">Price</th>
              <th className="px-3 py-2.5 text-right">Available Stock</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Updated</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/8">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-frf-cream/30">
                {canApprove && (
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selected.includes(row.id)}
                      onChange={() => toggleOne(row.id)}
                      aria-label={`Select ${row.title}`}
                      className="h-3.5 w-3.5 accent-frf-forest"
                    />
                  </td>
                )}
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-frf-forest/12 bg-frf-cream/50">
                      {row.primaryImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={row.primaryImage}
                          alt={row.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-frf-forest/40">
                          No img
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`${basePath}/${row.id}`}
                        className="block truncate font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {row.title}
                      </Link>
                      <p className="font-mono text-[10px] text-frf-forest/55">
                        ID: {row.id.slice(0, 8)} {row.isExportEligible ? '· EXPORT' : ''}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <p className="font-mono font-semibold text-frf-forest">{row.primarySku}</p>
                  <p className="text-[11px] text-frf-forest/60">
                    {row.variantCount} variant{row.variantCount === 1 ? '' : 's'}
                  </p>
                </td>
                <td className="px-3 py-2.5">
                  <p className="font-medium text-frf-forest">{row.categoryName}</p>
                  <p className="text-[11px] text-frf-forest/60">{row.vendorName}</p>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {row.minSalePricePaise ? (
                    <>
                      <p className="font-semibold text-frf-forest">
                        {formatInrFromPaise(row.minSalePricePaise)}
                      </p>
                      {row.minMrpPaise && row.minMrpPaise > row.minSalePricePaise && (
                        <p className="text-[10px] text-frf-forest/50 line-through">
                          {formatInrFromPaise(row.minMrpPaise)}
                        </p>
                      )}
                    </>
                  ) : (
                    <span className="text-frf-forest/45">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                  <span
                    className={`font-bold ${
                      row.totalAvailableStock === 0
                        ? 'text-rose-700'
                        : row.totalAvailableStock <= 10
                          ? 'text-amber-700'
                          : 'text-frf-forest'
                    }`}
                  >
                    {row.totalAvailableStock}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <StatusBadge status={row.approvalStatus} />
                </td>
                <td className="px-3 py-2.5 font-mono text-[11px] text-frf-forest/65">
                  {row.updatedAtIso ? row.updatedAtIso.slice(0, 10) : '—'}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <Link
                      href={`${basePath}/${row.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-frf-forest/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                    >
                      <Eye className="h-3 w-3" />
                      Manage
                    </Link>
                    <Link
                      href={`${basePath}/${row.id}/edit`}
                      className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
