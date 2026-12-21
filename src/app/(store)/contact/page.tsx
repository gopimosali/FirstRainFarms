import { type Metadata } from 'next';
import Link from 'next/link';
import {
  Clock,
  Gift,
  Mail,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sprout,
  Truck,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Contact Us',
  description:
    'Reach First Rain Farms for order support, 48-hour breakage replacements, weekly global shipping queries, bulk gifting, or village farmer partnerships.',
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
          We&apos;re Here to Help
        </p>
        <h1 className="mt-1.5 font-heading text-3xl font-bold text-frf-forest sm:text-4xl">
          Contact First Rain Farms
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/75">
          Questions about a harvest batch, delivery timeline, glass-jar replacement, or Friday
          international dispatch? Message our farm support team directly.
        </p>
      </div>

      {/* Primary Contact Channels */}
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
            <MessageCircle className="h-5 w-5" />
          </div>
          <h2 className="mt-3.5 font-heading text-base font-bold text-frf-forest">
            WhatsApp Support
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/70">
            Fastest response for order updates, PIN checks, and 48-hour breakage photo claims.
          </p>
          <p className="mt-3 font-mono text-xs font-bold text-frf-forest">
            +91 90000 00000 (WhatsApp)
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-frf-sage">
            <Clock className="h-3 w-3" /> Mon–Sat · 9:00 AM – 7:00 PM IST
          </p>
        </div>

        <div className="rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
            <Mail className="h-5 w-5" />
          </div>
          <h2 className="mt-3.5 font-heading text-base font-bold text-frf-forest">
            Email Support
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/70">
            For GST invoice copies, international customs queries, and order assistance.
          </p>
          <a
            href="mailto:care@firstrainfarms.com"
            className="mt-3 inline-block text-xs font-bold text-frf-terracotta underline underline-offset-4 hover:text-frf-forest"
          >
            care@firstrainfarms.com
          </a>
          <p className="mt-1 text-[11px] text-frf-forest/60">Typically replies within 4 business hours</p>
        </div>

        <div className="rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs sm:col-span-2 lg:col-span-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
            <MapPin className="h-5 w-5" />
          </div>
          <h2 className="mt-3.5 font-heading text-base font-bold text-frf-forest">
            Dispatch &amp; Export Hub
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/70">
            First Rain Farms (Seller of Record)
            <br />
            Guntur / Vijayawada Region, Andhra Pradesh — 522001, India
          </p>
          <p className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-frf-sage">
            <ShieldCheck className="h-3.5 w-3.5" /> FSSAI Registered · GST &amp; LUT Compliant
          </p>
        </div>
      </div>

      {/* Specialized Help Cards */}
      <div className="mt-8 grid gap-5 sm:grid-cols-3">
        <div className="rounded-2xl border border-frf-forest/10 bg-frf-cream/65 p-5">
          <Truck className="h-5 w-5 text-frf-terracotta" />
          <h3 className="mt-3 font-heading text-sm font-bold text-frf-forest">
            48-Hour Breakage Replacement
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
            Received a cracked jar or leaking seal? Send a photo with your order number within 48
            hours for a free replacement or full refund.
          </p>
          <Link
            href="/track"
            className="mt-3 inline-block text-xs font-bold text-frf-terracotta hover:text-frf-forest"
          >
            Track order first →
          </Link>
        </div>

        <div className="rounded-2xl border border-frf-forest/10 bg-frf-cream/65 p-5">
          <Gift className="h-5 w-5 text-frf-terracotta" />
          <h3 className="mt-3 font-heading text-sm font-bold text-frf-forest">
            Bulk &amp; Festival Gifting
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
            Custom village food gift hampers for weddings, corporate teams, and festivals with
            branded thank-you cards.
          </p>
          <Link
            href="/gifting"
            className="mt-3 inline-block text-xs font-bold text-frf-terracotta hover:text-frf-forest"
          >
            Explore gift packs →
          </Link>
        </div>

        <div className="rounded-2xl border border-frf-forest/10 bg-frf-cream/65 p-5">
          <Sprout className="h-5 w-5 text-frf-terracotta" />
          <h3 className="mt-3 font-heading text-sm font-bold text-frf-forest">
            Partner as a Village Farmer
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
            Produce pure small-batch ghee, cold-pressed oils, spices, or millets with valid FSSAI?
            Write to us to join our verified village network.
          </p>
          <a
            href="mailto:farms@firstrainfarms.com"
            className="mt-3 inline-block text-xs font-bold text-frf-terracotta hover:text-frf-forest"
          >
            farms@firstrainfarms.com →
          </a>
        </div>
      </div>
    </div>
  );
}
