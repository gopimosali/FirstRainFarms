import type { Metadata, Viewport } from 'next';
import { DM_Sans, Libre_Baskerville, Lora } from 'next/font/google';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import './globals.css';

const libreBaskerville = Libre_Baskerville({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-libre-baskerville',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const lora = Lora({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-lora',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'https://FirstRainFarms.com'),
  title: {
    default: 'First Rain Farms — Life Grows Here, Naturally.',
    template: '%s | First Rain Farms',
  },
  description:
    'Pure cultured cow ghee, cold-pressed oils, sun-dried spices, grains, millets, and homemade pickles crafted by verified village farmers across India. QR batch traceable.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'First Rain Farms',
    title: 'First Rain Farms — Life Grows Here, Naturally.',
    description:
      'Direct-from-village Indian foods crafted by verified farmers. Small-batch, QR traceable, delivered pan-India & weekly worldwide.',
    images: [{ url: '/og-social-preview.jpg', width: 1200, height: 630 }],
  },
};

export const viewport: Viewport = {
  themeColor: '#1E3F32',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${libreBaskerville.variable} ${dmSans.variable} ${lora.variable}`}
    >
      <body className="min-h-screen bg-frf-cream text-frf-forest antialiased">
        <NuqsAdapter>{children}</NuqsAdapter>
      </body>
    </html>
  );
}
