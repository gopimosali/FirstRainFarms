import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Order Status & Confirmation',
  description: 'Private order confirmation and live payment/dispatch status.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function OrderSuccessLayout({ children }: { children: React.ReactNode }) {
  return children;
}
