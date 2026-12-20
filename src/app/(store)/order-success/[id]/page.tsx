'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, Clock, QrCode } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatInrFromPaise } from '@/lib/tax/gst';

interface OrderStatusPayload {
  id: string;
  order_number: string;
  payment_status: string;
  fulfillment_status: string;
  is_export: boolean;
  destination_country_code: string;
  grand_total_paise: number;
  items: Array<{
    id: string;
    title: string;
    variant: string;
    batch_code: string;
    quantity: number;
    line_total_paise: number;
  }>;
}

export default function OrderSuccessPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id;
  const [order, setOrder] = useState<OrderStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    let attempts = 0;

    async function poll() {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          credentials: 'include',
        });
        if (!res.ok) {
          if (active) setError('Unable to load order confirmation.');
          return;
        }
        const data = (await res.json()) as OrderStatusPayload;
        if (active) setOrder(data);
        if (data.payment_status === 'PENDING' && attempts < 12 && active) {
          attempts += 1;
          setTimeout(poll, 2500);
        }
      } catch {
        if (active) setError('Network error checking payment status.');
      }
    }

    void poll();
    return () => {
      active = false;
    };
  }, [orderId]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-heading text-2xl font-bold text-frf-forest">{error}</h1>
        <Link
          href="/collections/all"
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream"
        >
          Back to Storefront
        </Link>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Clock className="mx-auto h-10 w-10 animate-pulse text-frf-terracotta" />
        <h1 className="mt-4 font-heading text-2xl font-bold text-frf-forest">
          Verifying your payment…
        </h1>
        <p className="mt-2 text-sm text-frf-forest/70">
          Waiting for verified payment confirmation from Razorpay.
        </p>
      </div>
    );
  }

  const isPaid = order.payment_status === 'PAID';

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="frf-paper-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-3">
          {isPaid ? (
            <CheckCircle2 className="h-9 w-9 text-frf-sage" />
          ) : (
            <Clock className="h-9 w-9 text-frf-ochre" />
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-frf-terracotta">
              Order {order.order_number}
            </p>
            <h1 className="font-heading text-2xl font-bold text-frf-forest">
              {isPaid ? 'Thank You! Your Village Harvest Is Confirmed' : 'Payment Processing…'}
            </h1>
          </div>
        </div>

        <p className="mt-3 text-sm text-frf-forest/75">
          {order.is_export
            ? `Your order is scheduled for our next Friday consolidated air shipment to ${order.destination_country_code}.`
            : 'Our village producers are preparing your fresh batch. Your GST invoice will be ready shortly.'}
        </p>

        <div className="mt-6 border-t border-frf-forest/10 pt-4">
          <ul className="divide-y divide-frf-forest/10 text-sm">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-frf-forest">{item.title}</p>
                  <p className="text-xs text-frf-forest/65">
                    {item.variant} × {item.quantity} ·{' '}
                    <Link
                      href={`/batch/${item.batch_code}`}
                      className="inline-flex items-center gap-1 font-mono text-frf-terracotta underline"
                    >
                      <QrCode className="h-3 w-3" />
                      {item.batch_code}
                    </Link>
                  </p>
                </div>
                <p className="font-semibold tabular-nums">
                  {formatInrFromPaise(item.line_total_paise)}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex justify-between border-t border-frf-forest/10 pt-3 font-bold text-frf-forest">
            <span>Total Paid</span>
            <span className="font-heading text-lg tabular-nums">
              {formatInrFromPaise(order.grand_total_paise)}
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/collections/all"
            className="inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
