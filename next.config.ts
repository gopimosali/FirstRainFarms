import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://checkout.razorpay.com https://challenges.cloudflare.com https://static.cloudflareinsights.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://cdn.firstrainfarms.com https://*.tile.openstreetmap.org",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://challenges.cloudflare.com https://cloudflareinsights.com https://*.r2.cloudflarestorage.com",
  "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/admin/guide': ['./docs/**/*.md'],
    '/admin/shipping': ['./src/lib/shipping/data/india-pincodes.tsv.gz'],
    '/api/admin/shipping/radius': ['./src/lib/shipping/data/india-pincodes.tsv.gz'],
    '/api/admin/shipping/pincodes': ['./src/lib/shipping/data/india-pincodes.tsv.gz'],
    '/api/og/harvest-share': [
      './public/brand/logos/logo-circular-icon.webp',
      './public/og-social-preview.jpg',
      './src/lib/brand/fonts/*',
    ],
  },
  images: {
    formats: ['image/webp'],
    qualities: [75, 90, 92, 95],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cdn.firstrainfarms.com',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.firstrainfarms.com' }],
        destination: 'https://firstrainfarms.com/:path*',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: cspDirectives },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self), interest-cohort=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      ...[
        '/track',
        '/track/:path*',
        '/order-success/:path*',
        '/orders/:path*',
        '/account',
        '/account/:path*',
        '/checkout',
        '/checkout/:path*',
      ].map((source) => ({
        source,
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive, nosnippet' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      })),
      {
        source: '/api/orders/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
    ];
  },
};

export default nextConfig;
