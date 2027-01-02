'use client';

import { ChevronRight, Globe, Package, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useQueryStates } from 'nuqs';
import { AccountSectionHeader, AccountStatusPill } from '@/components/store/account-shell';
import {
  type CustomerOrderFilter,
  formatAccountDate,
  formatDestinationCountry,
  getCustomerOrderStatusMeta,
} from '@/lib/account/dashboard-formatters';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { customerAccountQueryParsers } from '@/lib/url/query-params';

export interface CustomerOrderSummaryRow {
  id: string;
  orderNumber: string;
  createdAtIso: string;
  destinationCountryCode: string;
  isExport: boolean;
  paymentStatus: string;
  fulfillmentStatus: string;
  returnClaimStatus: string;
  grandTotalPaise: number;
  itemsSummary: string | null;
  totalUnits: number;
}

const FILTER_TABS: Array<{ key: CustomerOrderFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'In Progress' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'closed', label: 'Cancelled & Expired' },
];

export function AccountOrdersSection({
  orders,
  totalOrderCount,
}: {
  orders: CustomerOrderSummaryRow[];
  totalOrderCount: number;
}) {
  const [{ order_status: activeFilter }, setQuery] = useQueryStates(
    customerAccountQueryParsers,
    {
      history: 'replace',
      shallow: true,
    },
  );

  const enrichedOrders = orders.map((order) => ({
    order,
    statusMeta: getCustomerOrderStatusMeta({
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      returnClaimStatus: order.returnClaimStatus,
    }),
  }));

  const bucketCounts: Record<CustomerOrderFilter, number> = {
    all: enrichedOrders.length,
    active: enrichedOrders.filter((e) => e.statusMeta.filterBucket === 'active').length,
    delivered: enrichedOrders.filter((e) => e.statusMeta.filterBucket === 'delivered').length,
    closed: enrichedOrders.filter((e) => e.statusMeta.filterBucket === 'closed').length,
  };

  const filteredOrders =
    activeFilter === 'all'
      ? enrichedOrders
      : enrichedOrders.filter((e) => e.statusMeta.filterBucket === activeFilter);

  const showingCappedNote = totalOrderCount > orders.length;

  return (
    <section aria-labelledby="account-orders-heading" className="space-y-4">
      <AccountSectionHeader
        title="Your Orders"
        count={totalOrderCount}
        subtitle={
          showingCappedNote
            ? `Showing your ${orders.length} most recent harvests out of ${totalOrderCount} total orders.`
            : 'Select any order to inspect harvest batches, tracking updates, and GST invoices.'
        }
        action={
          totalOrderCount > 0 ? (
            <Link
              href="/track"
              className="inline-flex min-h-10 items-center text-xs font-semibold text-frf-terracotta hover:underline"
            >
              Track by order number →
            </Link>
          ) : undefined
        }
      />

      {orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-frf-forest/20 bg-white px-6 py-10 text-center">
          <Package className="mx-auto h-7 w-7 text-frf-forest/35" />
          <p className="mt-3 font-heading text-base font-bold text-frf-forest">
            You haven’t placed an order yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-frf-forest/65">
            Explore small-batch ghee, cold-pressed oils, sun-dried spices, and seasonal harvests
            direct from village farms.
          </p>
          <Link
            href="/shop"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
          >
            <ShoppingBag className="h-4 w-4" />
            Browse Village Harvests
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          {/* Filter Bar directly attached to the orders list */}
          <div className="border-b border-frf-forest/10 bg-frf-ivory/60 px-3 py-2.5 sm:px-4">
            <div
              role="tablist"
              aria-label="Filter orders by status"
              className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 no-scrollbar"
            >
              {FILTER_TABS.map((tab) => {
                const count = bucketCounts[tab.key];
                const isSelected = activeFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => void setQuery({ order_status: tab.key })}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-frf-terracotta/40 ${
                      isSelected
                        ? 'bg-frf-forest text-frf-cream'
                        : 'text-frf-forest/75 hover:bg-white hover:text-frf-forest'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        isSelected
                          ? 'bg-white/15 text-frf-cream'
                          : 'bg-frf-cream text-frf-forest/70'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-semibold text-frf-forest">
                No orders in this category
              </p>
              <p className="mt-1 text-xs text-frf-forest/65">
                Switch back to view all {orders.length} recent order
                {orders.length === 1 ? '' : 's'}.
              </p>
              <button
                type="button"
                onClick={() => void setQuery({ order_status: 'all' })}
                className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-ivory"
              >
                Show all orders
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Column Header */}
              <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_20px] items-center gap-4 border-b border-frf-forest/8 bg-white px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-frf-forest/55 sm:grid">
                <span>Order &amp; Harvest</span>
                <span>Status</span>
                <span className="text-right">Total</span>
                <span className="sr-only">Open</span>
              </div>

              <ul className="divide-y divide-frf-forest/8">
                {filteredOrders.map(({ order, statusMeta }) => {
                  const formattedDate = formatAccountDate(order.createdAtIso);
                  const countryName = formatDestinationCountry(order.destinationCountryCode);

                  return (
                    <li key={order.id}>
                      <Link
                        href={`/order-success/${order.id}`}
                        className="group block px-4 py-4 transition-colors hover:bg-frf-ivory/75 focus-visible:bg-frf-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-frf-terracotta/40 sm:grid sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_20px] sm:items-center sm:gap-4 sm:px-5"
                      >
                        {/* Order Number, Items & Metadata */}
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2 sm:justify-start">
                            <p className="font-mono text-sm font-semibold text-frf-forest group-hover:text-frf-terracotta">
                              {order.orderNumber}
                            </p>
                            <span className="font-heading text-sm font-bold tabular-nums text-frf-forest sm:hidden">
                              {formatInrFromPaise(order.grandTotalPaise)}
                            </span>
                          </div>

                          {order.itemsSummary && (
                            <p className="mt-0.5 truncate text-sm font-medium text-frf-forest/90">
                              {order.itemsSummary}
                            </p>
                          )}

                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-frf-forest/60">
                            <span>{formattedDate}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              {order.isExport && (
                                <Globe className="h-3 w-3 text-frf-terracotta" />
                              )}
                              {countryName}
                              {order.isExport ? ' (Export)' : ''}
                            </span>
                            {order.totalUnits > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {order.totalUnits} {order.totalUnits === 1 ? 'pack' : 'packs'}
                                </span>
                              </>
                            )}
                          </p>
                        </div>

                        {/* Plain-English Status Badges */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-0">
                          <AccountStatusPill
                            label={statusMeta.primaryLabel}
                            tone={statusMeta.primaryTone}
                          />
                          {statusMeta.secondaryLabel && statusMeta.secondaryTone && (
                            <AccountStatusPill
                              label={statusMeta.secondaryLabel}
                              tone={statusMeta.secondaryTone}
                            />
                          )}
                        </div>

                        {/* Desktop Right-Aligned Total */}
                        <div className="hidden text-right sm:block">
                          <span className="font-heading text-sm font-bold tabular-nums text-frf-forest">
                            {formatInrFromPaise(order.grandTotalPaise)}
                          </span>
                        </div>

                        {/* Affordance Chevron */}
                        <div className="hidden justify-end sm:flex">
                          <ChevronRight className="h-4 w-4 text-frf-forest/35 transition-transform group-hover:translate-x-0.5 group-hover:text-frf-terracotta" />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
