'use client';

import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Globe,
  HelpCircle,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Send,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
import Link from 'next/link';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildWhatsAppLink } from '@/lib/settings/payment-links';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

type TopicId =
  | 'order_help'
  | 'product_question'
  | 'bulk_gifting'
  | 'village_partner'
  | 'international_shipping'
  | 'general';

interface TopicOption {
  id: TopicId;
  label: string;
  icon: typeof Package;
  placeholder: string;
  helperNote?: string;
  showOrderField?: boolean;
}

const TOPICS: TopicOption[] = [
  {
    id: 'order_help',
    label: 'Order & Delivery',
    icon: Package,
    showOrderField: true,
    helperNote:
      'Need a 24-hour damage or freshness replacement (subject to product type)? Share your order number here or send a quick photo on WhatsApp for the fastest turnaround.',
    placeholder:
      'Tell us how we can help with your order, delivery address, or a damaged jar…',
  },
  {
    id: 'product_question',
    label: 'Product & Batch',
    icon: HelpCircle,
    placeholder:
      'Ask us about ingredients, harvest dates, shelf life, or which pack size suits your family…',
  },
  {
    id: 'bulk_gifting',
    label: 'Festival & Gifting',
    icon: Gift,
    helperNote:
      'Planning wedding favors, family gift hampers, or festive corporate boxes? Share approximate box count and delivery date.',
    placeholder:
      'Tell us the occasion, number of gift boxes you are considering, and your target delivery date…',
  },
  {
    id: 'village_partner',
    label: 'Village Farmer Partner',
    icon: Sprout,
    helperNote:
      'We visit every village farming family and traditional food maker in person before welcoming them onto First Rain Farms.',
    placeholder:
      'Share the village, district/state, and the foods grown or crafted by the family or group…',
  },
  {
    id: 'international_shipping',
    label: 'Worldwide Shipping',
    icon: Globe,
    showOrderField: true,
    helperNote:
      'International parcels are packed fresh and dispatched together every Friday (order cutoff: Wednesday 11:59 PM IST).',
    placeholder:
      'Share your destination country, items you want to ship, or any questions about Friday air dispatch…',
  },
  {
    id: 'general',
    label: 'Something Else',
    icon: MessageCircle,
    placeholder: 'Write your message here — our team reads every note personally…',
  },
];

interface ContactWorkspaceProps {
  whatsappNumber: string;
  supportEmail: string;
}

export function ContactWorkspace({ whatsappNumber, supportEmail }: ContactWorkspaceProps) {
  const [topic, setTopic] = useState<TopicId>('order_help');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'wa' | 'email' | null>(null);

  const formRef = useRef<HTMLDivElement | null>(null);
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const activeTopic = TOPICS.find((t) => t.id === topic) ?? TOPICS[0]!;

  const mountTurnstile = useCallback(() => {
    if (!TURNSTILE_SITE_KEY || submittedRef) return;
    if (!window.turnstile || !turnstileContainerRef.current) return;
    if (turnstileWidgetIdRef.current) return;

    turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: 'light',
      callback: (token) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(null),
      'error-callback': () => setTurnstileToken(null),
    });
  }, [submittedRef]);

  useEffect(() => {
    if (turnstileReady) mountTurnstile();
    return () => {
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileReady, mountTurnstile]);

  async function handleCopy(value: string, field: 'wa' | 'email') {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Please enter your name.');
      return;
    }
    if (!phone.trim() && !email.trim()) {
      setError('Please share either your phone/WhatsApp number or email address so we can reply.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please share a little more detail (at least 10 characters).');
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the quick security check below before sending.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          order_number: activeTopic.showOrderField ? orderNumber.trim() : '',
          message: message.trim(),
          website,
          turnstile_token: turnstileToken,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reference_code?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(
          data.error ??
            'Could not send your message right now. Please try WhatsApp or email directly.',
        );
        setTurnstileToken(null);
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
        }
        return;
      }
      setSubmittedRef(data.reference_code ?? 'MSG-RECEIVED');
    } catch {
      setError('Network error sending your message. Please check your connection or use WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  }

  function jumpToPartnerForm() {
    setSubmittedRef(null);
    setTopic('village_partner');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const directWaHref = buildWhatsAppLink(
    whatsappNumber,
    'Hi First Rain Farms! I have a question and would love some help.',
  );

  const followUpWaHref = buildWhatsAppLink(
    whatsappNumber,
    `Hi First Rain Farms! I just sent a message (${submittedRef ?? ''}) about "${activeTopic.label}"${orderNumber ? ` (Order ${orderNumber})` : ''}.`,
  );

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
      {TURNSTILE_SITE_KEY && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => setTurnstileReady(true)}
        />
      )}

      {/* Left: Warm Interactive Message Form */}
      <div
        ref={formRef}
        className="scroll-mt-24 rounded-3xl border border-frf-forest/12 bg-white p-6 shadow-xs sm:p-8 lg:col-span-7"
      >
        {submittedRef ? (
          <div className="py-6 text-center sm:py-10">
            <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-frf-cream text-frf-sage">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <p className="mt-4 font-mono text-xs font-bold uppercase tracking-widest text-frf-terracotta">
              Reference · {submittedRef}
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest">
              Thank you, {name.trim().split(' ')[0]} — we’ve received your note.
            </h2>
            <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-frf-forest/75">
              Our care team reads every message personally and typically replies within{' '}
              <strong>4 business hours</strong> (Mon–Sat, 9 AM – 7 PM IST).
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <a
                href={followUpWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-semibold text-white transition hover:bg-frf-terracotta"
              >
                <MessageCircle className="h-4 w-4" />
                Need a faster reply? Continue on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  setSubmittedRef(null);
                  setMessage('');
                  setOrderNumber('');
                  setTurnstileToken(null);
                }}
                className="inline-flex min-h-11 items-center rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta"
              >
                Send Another Message
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            <div>
              <h2 className="font-heading text-xl font-bold text-frf-forest sm:text-2xl">
                Send us a message
              </h2>
              <p className="mt-1 text-xs text-frf-forest/65 sm:text-sm">
                Pick a topic below and write to us in plain words — we’ll get back to you promptly.
              </p>
            </div>

            {/* Topic Selector */}
            <fieldset>
              <legend className="text-xs font-semibold text-frf-forest">
                What can we help you with?
              </legend>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {TOPICS.map((item) => {
                  const Icon = item.icon;
                  const selected = item.id === topic;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTopic(item.id)}
                      className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                        selected
                          ? 'border-frf-forest bg-frf-forest text-white shadow-2xs'
                          : 'border-stone-200 bg-frf-ivory/60 text-frf-forest hover:border-frf-terracotta/60 hover:bg-white'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          selected ? 'text-frf-ochre' : 'text-frf-terracotta'
                        }`}
                      />
                      <span className="leading-tight">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {activeTopic.helperNote && (
              <div className="rounded-2xl border border-frf-forest/10 bg-frf-cream/65 px-4 py-3 text-xs leading-relaxed text-frf-forest/80">
                {activeTopic.helperNote}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
              >
                {error}
              </div>
            )}

            {/* Hidden Honeypot */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="contact-website">Website</label>
              <input
                id="contact-website"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="contact-name"
                  className="mb-1.5 block text-xs font-semibold text-frf-forest"
                >
                  Your Name <span className="text-frf-terracotta">*</span>
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lakshmi Narayana"
                  className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-frf-forest placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                />
              </div>

              <div>
                <label
                  htmlFor="contact-phone"
                  className="mb-1.5 block text-xs font-semibold text-frf-forest"
                >
                  Phone / WhatsApp
                </label>
                <input
                  id="contact-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-frf-forest placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                />
              </div>

              <div>
                <label
                  htmlFor="contact-email"
                  className="mb-1.5 block text-xs font-semibold text-frf-forest"
                >
                  Email Address
                </label>
                <input
                  id="contact-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-frf-forest placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                />
              </div>
              <p className="-mt-2 text-[11px] text-frf-forest/55 sm:col-span-2">
                Share at least one — phone/WhatsApp or email — so our team can get back to you.
              </p>

              {activeTopic.showOrderField && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="contact-order"
                    className="mb-1.5 block text-xs font-semibold text-frf-forest"
                  >
                    Order Number <span className="font-normal text-frf-forest/55">(optional)</span>
                  </label>
                  <input
                    id="contact-order"
                    type="text"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    placeholder="e.g. FRF-2026-000104"
                    className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 font-mono text-sm text-frf-forest placeholder:font-sans placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label
                  htmlFor="contact-message"
                  className="mb-1.5 block text-xs font-semibold text-frf-forest"
                >
                  Your Message <span className="text-frf-terracotta">*</span>
                </label>
                <textarea
                  id="contact-message"
                  required
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={activeTopic.placeholder}
                  className="w-full rounded-xl border border-stone-300 bg-white p-3.5 text-sm leading-relaxed text-frf-forest placeholder:text-stone-400 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15"
                />
              </div>
            </div>

            {TURNSTILE_SITE_KEY && (
              <div className="flex min-h-[65px] items-center">
                <div ref={turnstileContainerRef} />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || (Boolean(TURNSTILE_SITE_KEY) && !turnstileToken)}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-frf-forest px-6 text-sm font-semibold text-white shadow-xs transition hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? 'Sending your message…' : 'Send Message'}</span>
            </button>
          </form>
        )}
      </div>

      {/* Right: Direct Human Care Channels */}
      <aside className="space-y-4 lg:col-span-5">
        {/* WhatsApp Direct Care */}
        <div className="rounded-3xl border border-frf-forest/15 bg-frf-forest p-6 text-frf-cream shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-frf-ochre">
              <MessageCircle className="h-3.5 w-3.5" />
              Fastest Reply
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-frf-cream/80">
              <Clock className="h-3.5 w-3.5 text-frf-ochre" />
              Mon–Sat · 9 AM – 7 PM IST
            </span>
          </div>

          <h2 className="mt-4 font-heading text-xl font-bold text-white">Chat on WhatsApp</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-frf-cream/85 sm:text-sm">
            Reach our family care desk directly for order updates, delivery help, or sharing a
            photo if a jar ever arrives damaged.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <a
              href={directWaHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-cream px-5 text-xs font-bold text-frf-forest transition hover:bg-white"
            >
              <MessageCircle className="h-4 w-4 text-frf-terracotta" />
              Open WhatsApp
            </a>
            <button
              type="button"
              onClick={() => handleCopy(whatsappNumber, 'wa')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-frf-cream/25 bg-white/5 px-4 font-mono text-xs font-semibold text-frf-cream transition hover:border-frf-ochre hover:bg-white/10"
            >
              {copiedField === 'wa' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-frf-ochre" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-frf-ochre" />
                  {whatsappNumber}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Email Care */}
        <div className="rounded-3xl border border-frf-forest/12 bg-white p-6 shadow-2xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-frf-cream text-frf-terracotta">
                <Mail className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-heading text-base font-bold text-frf-forest">Email Our Team</h2>
                <p className="text-xs text-frf-forest/65">Typically replies within 4 business hours</p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <a
              href={`mailto:${supportEmail}`}
              className="text-sm font-bold text-frf-terracotta underline decoration-frf-terracotta/40 underline-offset-4 transition hover:text-frf-forest"
            >
              {supportEmail}
            </a>
            <button
              type="button"
              onClick={() => handleCopy(supportEmail, 'email')}
              aria-label="Copy support email"
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-frf-ivory px-2.5 py-1 text-[11px] font-semibold text-frf-forest transition hover:border-frf-terracotta"
            >
              {copiedField === 'email' ? (
                <>
                  <Check className="h-3 w-3 text-frf-sage" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Dispatch Hub & 24h Care Promise */}
        <div className="rounded-3xl border border-frf-forest/12 bg-white p-6 shadow-2xs">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-frf-cream text-frf-terracotta">
              <MapPin className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-heading text-base font-bold text-frf-forest">
                Packing &amp; Dispatch Hub
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
                First Rain Farms · Andhra Pradesh, India
                <br />
                Small-batch packing for India &amp; weekly Friday worldwide dispatch.
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-frf-cream/65 p-4">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-forest">
              <ShieldCheck className="h-4 w-4 text-frf-sage" />
              24-Hour Replacement Promise
            </p>
            <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
              If an item arrives damaged or compromised, share a photo within 24 hours of delivery.
              Replacement, wallet credit, or refund eligibility depends on the product.
            </p>
          </div>
        </div>

        {/* Village Farmer Partner Invitation */}
        <div className="rounded-3xl border border-frf-forest/12 bg-frf-cream/70 p-6">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-terracotta">
            <Sprout className="h-4 w-4" />
            For Village Farmers &amp; Makers
          </p>
          <h2 className="mt-2 font-heading text-base font-bold text-frf-forest">
            Know a village family crafting authentic foods?
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/75">
            We partner directly with small-batch farmers and traditional makers across India.
            Introduce them and our sourcing team will reach out for an in-person visit.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={jumpToPartnerForm}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-terracotta transition hover:text-frf-forest"
            >
              Introduce a farmer in the form
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <Link
              href="/our-villages"
              className="text-xs font-semibold text-frf-forest/70 underline underline-offset-4 hover:text-frf-terracotta"
            >
              Read our village story
            </Link>
          </div>
        </div>
      </aside>
    </div>
  );
}
