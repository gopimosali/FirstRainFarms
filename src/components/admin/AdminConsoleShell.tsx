'use client';

import {
  ExternalLink,
  LayoutDashboard,
  Menu,
  Package,
  ScrollText,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
}

const OPS_NAV: NavItem[] = [
  { href: '/admin', label: 'Command Center', icon: LayoutDashboard, exact: true },
  { href: '/admin/orders', label: 'Orders & Fulfillment', icon: ShoppingBag },
  { href: '/admin/catalog', label: 'Catalog & Stock', icon: Package },
  { href: '/admin/vendors', label: 'Vendors & Payouts', icon: Store },
];

const CONFIG_NAV: NavItem[] = [
  { href: '/admin/settings', label: 'Payment & Settings', icon: SlidersHorizontal },
  { href: '/admin/staff', label: 'Staff & Invites', icon: Users },
  { href: '/admin/audit', label: 'Audit Logs', icon: ScrollText },
];

export function AdminConsoleShell({
  userName,
  userEmail,
  children,
}: {
  userName: string;
  userEmail: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  function isActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  function renderNavGroup(title: string, items: NavItem[]) {
    return (
      <div>
        <p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-frf-cream/50">
          {title}
        </p>
        <nav className="mt-2 space-y-1">
          {items.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-frf-ochre/20 font-semibold text-frf-ochre shadow-2xs ring-1 ring-frf-ochre/30'
                    : 'text-frf-cream/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-frf-ochre' : 'text-frf-cream/70'}`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-frf-forest text-frf-cream">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <Link href="/admin" onClick={() => setMobileOpen(false)} className="block">
          <span className="block font-heading text-base font-bold tracking-tight text-frf-ochre">
            First Rain Farms
          </span>
          <span className="block text-[11px] font-medium text-frf-cream/65">
            Admin &amp; Ops Console
          </span>
        </Link>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-frf-cream/80 hover:bg-white/10 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Vertical Navigation */}
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {renderNavGroup('Operations', OPS_NAV)}
        {renderNavGroup('Configuration & Security', CONFIG_NAV)}
      </div>

      {/* Footer: Signed-in Admin + Quick Links */}
      <div className="border-t border-white/10 p-4 text-xs">
        <div className="flex items-center gap-2.5 rounded-xl bg-white/5 px-3 py-2.5">
          <UserCircle2 className="h-7 w-7 shrink-0 text-frf-ochre" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-frf-cream">{userName}</p>
            <p className="truncate text-[11px] text-frf-cream/65">{userEmail}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 px-1 text-[11px] font-semibold">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-frf-ochre hover:underline"
          >
            Storefront
            <ExternalLink className="h-3 w-3" />
          </Link>
          <Link href="/account" className="text-frf-cream/75 hover:text-white">
            My Account
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F3] lg:flex">
      {/* Desktop Sticky Left Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-frf-forest/15">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop + Left Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-2xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Right Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-frf-forest/15 bg-frf-forest px-4 text-frf-cream lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-frf-cream hover:bg-white/10"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link href="/admin" className="font-heading text-sm font-bold text-frf-ochre">
              FRF Admin
            </Link>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-frf-ochre hover:underline"
          >
            Storefront
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
