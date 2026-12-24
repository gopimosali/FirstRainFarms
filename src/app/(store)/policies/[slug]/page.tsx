import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

interface PolicyDoc {
  title: string;
  updatedAt: string;
  sections: { heading: string; body: string }[];
}

const POLICIES: Record<string, PolicyDoc> = {
  terms: {
    title: 'Terms & Conditions',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: '1. Seller of Record & Brand Guarantee',
        body: 'First Rain Farms (FirstRainFarms.com) is the sole Seller of Record for all domestic and international orders placed on this platform. Verified village farmers and cooperatives supply small-batch harvests under the First Rain Farms quality and FSSAI compliance umbrella.',
      },
      {
        heading: '2. Prepaid-Only Orders & Pricing',
        body: 'All prices in India are displayed in INR inclusive of applicable Indian GST. To protect fragile glass-jar food shipments from transit wastage, First Rain Farms operates Prepaid-Only via Razorpay (UPI, Cards, Netbanking) and First Rain Wallet.',
      },
      {
        heading: '3. Harvest Freshness (FEFO)',
        body: 'Every shipment is allocated from verified active batches using First Expired, First Out (FEFO) rules with strict minimum remaining shelf-life guarantees (domestic and extended international buffers).',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy (India DPDP Act Aligned)',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: '1. Data We Collect',
        body: 'We collect only the information required to fulfill your food orders safely: name, mobile phone number (for OTP login & WhatsApp order/tracking alerts), delivery address, and optional email address for GST tax invoices.',
      },
      {
        heading: '2. Explicit Marketing Consent & Opt-Out',
        body: 'Promotional WhatsApp reorder nudges and seasonal harvest alerts are sent only with explicit opt-in consent. Transactional order, shipping, and OTP messages remain active for order fulfillment.',
      },
      {
        heading: '3. Security & Erasure Requests',
        body: 'Sessions use server-backed HttpOnly cookies and private documents are served only through 5-minute signed links. You may request account data export or PII anonymization at support@firstrainfarms.com (statutory GST tax invoice records are retained as required by Indian law).',
      },
    ],
  },
  shipping: {
    title: 'Shipping & Weekly International Export Policy',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: '1. Pan-India Domestic Delivery',
        body: 'Shelf-stable dry staples and hub-consolidated glass jars ship pan-India within 2–5 business days. Free eco-safe shipping applies on domestic orders above ₹999. Preservative-free homemade jars respect weekend dispatch cutoffs to avoid hot courier hub delays.',
      },
      {
        heading: '2. Local Fresh Produce',
        body: 'Fresh farm produce is delivered exclusively in approved local PIN codes during scheduled delivery slots.',
      },
      {
        heading: '3. Weekly Consolidated International Shipping',
        body: 'International orders (US, UK, UAE, Canada, EU and eligible destinations) are consolidated at our central hub and dispatched every Friday (order cutoff Wednesday 23:59 IST). Exports are zero-rated (0% GST under LUT) and ship DDU (destination import duties/taxes, if assessed by local customs, are payable by the recipient) until DDP is enabled. Country food restrictions apply automatically at checkout.',
      },
    ],
  },
  refunds: {
    title: 'Refund, Cancellation & Glass-Jar Breakage Policy',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: '1. Pre-Dispatch Cancellation',
        body: 'Domestic orders may be cancelled in one click before packing begins; international orders may be cancelled up to 12 hours before Wednesday 23:59 IST weekly cutoff for a 100% refund.',
      },
      {
        heading: '2. 24-Hour Damage & Freshness Replacement (Depends on Product)',
        body: 'If an item arrives damaged, leaking, or compromised in freshness, upload 1–3 photos in your Account Orders page within 24 hours of delivery. Eligibility and resolution depend on the product type (fresh/perishable harvests vs. sealed glass jars and pantry staples): for domestic orders, approved claims are resolved via a free replacement, instant First Rain Wallet credit, or Razorpay refund. For international orders, approved claims are resolved via partial Razorpay refund, First Rain Wallet credit, or free inclusion in your next weekly shipment.',
      },
      {
        heading: '3. Food Safety & Non-Returnable Policy',
        body: 'Because food items cannot be safely restocked once opened or returned in transit, standard change-of-mind returns after delivery are not accepted.',
      },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(POLICIES).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const policy = POLICIES[slug];
  if (!policy) return { title: 'Policy Not Found' };
  return { title: policy.title, alternates: { canonical: `/policies/${slug}` } };
}

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const policy = POLICIES[slug];
  if (!policy) notFound();

  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-frf-terracotta">
        First Rain Farms Compliance · Updated {policy.updatedAt}
      </p>
      <h1 className="mt-2 font-heading text-3xl font-bold text-frf-forest sm:text-4xl">
        {policy.title}
      </h1>

      <div className="mt-8 space-y-6 rounded-2xl border border-frf-forest/15 bg-white/75 p-6 sm:p-8">
        {policy.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="font-heading text-lg font-bold text-frf-forest">{section.heading}</h2>
            <p className="mt-2 text-sm leading-relaxed text-frf-forest/80">{section.body}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
