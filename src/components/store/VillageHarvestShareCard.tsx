'use client';

import Image from 'next/image';
import {
  Check,
  Copy,
  Download,
  HeartHandshake,
  Loader2,
  Share2,
  Sprout,
} from 'lucide-react';
import { useState } from 'react';
import {
  buildFacebookShareUrl,
  buildInstagramCaption,
  buildShareCardCopy,
  buildShareHeadlineText,
  buildTrackedShareUrl,
  buildWhatsAppShareUrl,
  buildXShareUrl,
  DEFAULT_APP_ORIGIN,
  SHARE_CARD_HEADING,
  type OrderShareContext,
} from '@/lib/brand/harvest-share';

interface VillageHarvestShareCardProps {
  share: OrderShareContext;
  variant?: 'default' | 'compact';
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.29-1.65a11.87 11.87 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.18-3.47-8.42Zm-8.46 18.33h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.85 9.85 0 0 1-1.51-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 6.99 2.9a9.82 9.82 0 0 1 2.9 7c0 5.45-4.44 9.88-9.9 9.88Zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.48-1.75-1.65-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.06 2.88 1.21 3.08.15.2 2.09 3.19 5.07 4.47.71.31 1.26.49 1.69.63.71.22 1.35.19 1.86.12.57-.08 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
    </svg>
  );
}

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.43.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.43.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.43-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.43-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63c-.79.31-1.46.72-2.12 1.39A5.86 5.86 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.31.79.72 1.46 1.39 2.12.66.67 1.33 1.08 2.12 1.39.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56.79-.31 1.46-.72 2.12-1.39a5.86 5.86 0 0 0 1.39-2.12c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.86 5.86 0 0 0-1.39-2.12A5.86 5.86 0 0 0 19.86.63c-.76-.3-1.64-.5-2.91-.56C15.67.01 15.26 0 12 0Zm0 5.84A6.16 6.16 0 1 0 18.16 12 6.16 6.16 0 0 0 12 5.84Zm0 10.16A4 4 0 1 1 16 12a4 4 0 0 1-4 4Zm7.85-10.4a1.44 1.44 0 1 1-1.44-1.44 1.44 1.44 0 0 1 1.44 1.44Z" />
    </svg>
  );
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M22.67 0H1.33C.6 0 0 .6 0 1.33v21.34C0 23.4.6 24 1.33 24h11.49v-9.29H9.69v-3.62h3.13V8.41c0-3.1 1.89-4.79 4.66-4.79 1.32 0 2.46.1 2.79.14v3.24h-1.92c-1.5 0-1.79.72-1.79 1.77v2.32h3.58l-.47 3.62h-3.11V24h6.11c.73 0 1.33-.6 1.33-1.33V1.33C24 .6 23.4 0 22.67 0Z" />
    </svg>
  );
}

function XSocialIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

export function VillageHarvestShareCard({
  share,
  variant = 'default',
}: VillageHarvestShareCardProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [instagramBusy, setInstagramBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const origin = DEFAULT_APP_ORIGIN;
  const whatsappUrl = buildWhatsAppShareUrl(share, origin);
  const facebookUrl = buildFacebookShareUrl(share, origin);
  const xUrl = buildXShareUrl(share, origin);
  const copyUrl = buildTrackedShareUrl(share.sharePath, 'copy_link', origin);
  const nativeUrl = buildTrackedShareUrl(share.sharePath, 'native_share', origin);
  const storyDownloadUrl = `${share.storyImagePath}&download=1`;
  const copyText = buildShareCardCopy(share.primaryVillage);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(copyUrl);
      setCopiedLink(true);
      setFeedback('Share link copied! Paste it in any family chat or group.');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setFeedback('Could not access clipboard — please use WhatsApp or Save Story Card.');
    }
  }

  async function handleInstagramShare() {
    setInstagramBusy(true);
    setFeedback(null);
    const caption = buildInstagramCaption(share, origin);

    try {
      await navigator.clipboard.writeText(caption).catch(() => {});

      const res = await fetch(share.storyImagePath);
      if (res.ok) {
        const blob = await res.blob();
        const file = new File([blob], `first-rain-farms-${share.primarySlug}-story.jpg`, {
          type: 'image/jpeg',
        });

        // Mobile Safari / Android Chrome: share the 9:16 Story Card directly to Instagram Stories / Apps
        if (
          typeof navigator !== 'undefined' &&
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [file] })
        ) {
          await navigator.share({
            files: [file],
            title: SHARE_CARD_HEADING,
            text: caption,
          });
          setFeedback('Caption copied too — paste it in your Instagram Story or post!');
          return;
        }

        // Desktop / browsers without file share: download the 9:16 Story Card & copy caption
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `first-rain-farms-${share.primarySlug}-story.jpg`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

        setFeedback(
          '9:16 Instagram Story card saved & caption copied — upload it to your Instagram Story or WhatsApp Status!',
        );
        return;
      }

      setFeedback('Instagram caption & link copied — share it on your Story or bio!');
    } catch (err) {
      // Ignore user cancelling native share sheet
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setFeedback('Instagram caption copied — use Save Story Card to download the 9:16 image.');
    } finally {
      setInstagramBusy(false);
    }
  }

  async function handleNativeShare() {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: `${share.primaryTitle} — First Rain Farms`,
        text: buildShareHeadlineText(share).replace(/:$/, ''),
        url: nativeUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  }

  const isCompact = variant === 'compact';

  return (
    <section
      aria-label={SHARE_CARD_HEADING}
      className={`overflow-hidden rounded-3xl border border-frf-forest/12 bg-gradient-to-br from-frf-cream/90 via-white to-frf-cream/55 shadow-2xs ${
        isCompact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-frf-terracotta/12 text-frf-terracotta">
          <HeartHandshake className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
            Spread the Word
          </p>
          <h2
            className={`mt-0.5 font-heading font-bold text-frf-forest ${
              isCompact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
            }`}
          >
            {SHARE_CARD_HEADING}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-frf-forest/75 sm:text-sm">{copyText}</p>
        </div>
      </div>

      {/* Harvest preview strip showing featured highest-value product + companion picks */}
      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-frf-forest/10 bg-white/90 p-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-frf-cream">
          {share.primaryImageUrl ? (
            <Image
              src={share.primaryImageUrl}
              alt={share.primaryTitle}
              fill
              sizes="56px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-frf-forest/40">
              <Sprout className="h-5 w-5" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-frf-forest sm:text-sm">
            {share.primaryTitle}
          </p>
          {share.otherTitles.length > 0 ? (
            <p className="mt-0.5 truncate text-[11px] text-frf-forest/65">
              + {share.otherTitles.join(', ')}
              {share.totalUniqueProducts > 3 ? ` & ${share.totalUniqueProducts - 3} more` : ''}
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] text-frf-forest/65">
              {share.primaryVillage
                ? `Direct from ${share.primaryVillage} · FirstRainFarms.com`
                : 'Direct from Indian village farms · FirstRainFarms.com'}
            </p>
          )}
        </div>

        {share.otherImageUrls.filter(Boolean).length > 0 && (
          <div className="hidden shrink-0 items-center -space-x-2 sm:flex">
            {share.otherImageUrls.slice(0, 2).map((imgUrl, idx) =>
              imgUrl ? (
                <div
                  key={`${share.otherSlugs[idx] ?? idx}`}
                  className="relative h-10 w-10 overflow-hidden rounded-lg border-2 border-white bg-frf-cream shadow-2xs"
                >
                  <Image
                    src={imgUrl}
                    alt={share.otherTitles[idx] ?? 'Companion harvest'}
                    fill
                    sizes="40px"
                    className="object-cover"
                  />
                </div>
              ) : null,
            )}
          </div>
        )}
      </div>

      {/* Primary Share Row: WhatsApp + Instagram */}
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-bold text-frf-cream transition-colors hover:bg-frf-terracotta"
        >
          <WhatsAppIcon className="h-4 w-4 shrink-0" />
          Share on WhatsApp
        </a>

        <button
          type="button"
          disabled={instagramBusy}
          onClick={handleInstagramShare}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-frf-terracotta/35 bg-frf-terracotta/10 px-5 text-xs font-bold text-frf-terracotta transition-colors hover:bg-frf-terracotta hover:text-white disabled:opacity-60"
        >
          {instagramBusy ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <InstagramIcon className="h-4 w-4 shrink-0" />
          )}
          {instagramBusy ? 'Preparing Story Card…' : 'Share on Instagram'}
        </button>
      </div>

      {/* Secondary Channels Row: Facebook, X, Copy Link, Save Story Card, More */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <a
          href={facebookUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-frf-forest/15 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-cream/60"
        >
          <FacebookIcon className="h-3.5 w-3.5 shrink-0 text-[#1877F2]" />
          Facebook
        </a>

        <a
          href={xUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-frf-forest/15 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-cream/60"
        >
          <XSocialIcon className="h-3.5 w-3.5 shrink-0" />
          Post on X
        </a>

        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-frf-forest/15 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-cream/60"
        >
          {copiedLink ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
          )}
          {copiedLink ? 'Copied!' : 'Copy Link'}
        </button>

        <a
          href={storyDownloadUrl}
          download={`first-rain-farms-${share.primarySlug}-story.jpg`}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-frf-forest/15 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Story Card</span>
          <span className="sm:hidden">Save Card</span>
        </a>

        <button
          type="button"
          onClick={handleNativeShare}
          aria-label="Share with other apps"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-frf-forest/15 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-cream/60"
        >
          <Share2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {feedback && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[11px] font-semibold text-emerald-900"
        >
          {feedback}
        </p>
      )}
    </section>
  );
}
