import { ArrowRight, ChevronDown, Clock, Gift, PackageSearch, Truck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactWorkspace } from '@/components/store/contact-workspace';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Contact Us — First Rain Farms',
  description:
    'Write to First Rain Farms for order care, harvest questions, festival gift boxes, weekly worldwide shipping, or introducing a village farmer.',
};

const QUICK_ANSWERS = [
  {
    q: 'How soon is my order packed and shipped?',
    a: 'Orders across India are freshly packed from the current harvest batch and dispatched within 1–2 working days. Orders placed for overseas addresses are packed fresh and dispatched together every Friday (cutoff: Wednesday 11:59 PM IST).',
  },
  {
    q: 'What should I do if a glass jar arrives damaged?',
    a: 'Send us a quick photo along with your order number on WhatsApp or using the form above within 24 hours of delivery. Depending on the product, we will arrange a free replacement, wallet credit, or full refund promptly.',
  },
  {
    q: 'Can I customize gift boxes for weddings, festivals, or corporate teams?',
    a: 'Yes — select “Festival & Gifting” in the form above with your occasion, rough quantity, and date. We can include personal notes and custom assortments of ghee, oils, spices, honey, and traditional snacks.',
  },
] as const;

export default async function ContactPage() {
  const settings = await getPaymentSupportSettings();

  return (
    <div className="bg-frf-ivory">
      {/* Warm Editorial Contact Header */}
      <section className="border-b border-frf-forest/10 bg-frf-cream/75">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              <Clock className="h-3.5 w-3.5" />
              Real People · Mon–Sat, 9:00 AM – 7:00 PM IST
            </p>
            <h1 className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl lg:text-[44px]">
              We’d love to hear from you.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-frf-forest/80 sm:text-base">
              Whether you have a question about a harvest, need help with a delivery, want to plan
              family gift boxes, or would like to introduce a village farmer — our team reads and
              replies to every message personally.
            </p>
          </div>

          {/* Instant Self-Service Shortcuts */}
          <div className="mt-7 flex flex-wrap gap-2.5">
            <Link
              href="/track"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-frf-forest/15 bg-white px-4 text-xs font-semibold text-frf-forest shadow-2xs transition hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              <PackageSearch className="h-3.5 w-3.5 text-frf-terracotta" />
              Track an Order or Batch QR
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/gifting"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-frf-forest/15 bg-white px-4 text-xs font-semibold text-frf-forest shadow-2xs transition hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              <Gift className="h-3.5 w-3.5 text-frf-terracotta" />
              Combos &amp; Gift Boxes
            </Link>
            <Link
              href="/policies/shipping"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-frf-forest/15 bg-white px-4 text-xs font-semibold text-frf-forest shadow-2xs transition hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              <Truck className="h-3.5 w-3.5 text-frf-terracotta" />
              Shipping Timelines
            </Link>
          </div>
        </div>
      </section>

      {/* Main Split Contact Workspace */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <ContactWorkspace
          whatsappNumber={settings.whatsapp_number}
          supportEmail={settings.support_email}
        />

        {/* Quick Helpful Answers */}
        <div className="mt-12 rounded-3xl border border-frf-forest/10 bg-white p-6 shadow-2xs sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
                Quick Answers
              </p>
              <h2 className="mt-1.5 font-heading text-xl font-bold text-frf-forest sm:text-2xl">
                Common questions before you write
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-frf-forest/70 sm:text-sm">
                A few quick answers on dispatch timing, glass-jar care, and custom gift boxes.
              </p>
            </div>
            <div className="divide-y divide-frf-forest/10 lg:col-span-8">
              {QUICK_ANSWERS.map((item) => (
                <details key={item.q} className="group py-3.5 first:pt-0 last:pb-0">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-frf-forest transition hover:text-frf-terracotta [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-frf-terracotta transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2.5 pr-6 text-sm leading-relaxed text-frf-forest/75">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
