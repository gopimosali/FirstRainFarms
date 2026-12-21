'use client';

import {
  ChevronRight,
  ExternalLink,
  LayoutDashboard,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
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

const ALL_NAV = [...OPS_NAV, ...CONFIG_NAV];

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
  const [collapsed, setCollapsed] = useState(false);

  function isActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  const activeItem = ALL_NAV.find((item) => isActive(item)) ?? OPS_NAV[0]!;

  function renderNavGroup(title: string, items: NavItem[], isCompact: boolean) {
    return (
      <div>
        {!isCompact ? (
          <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-frf-cream/45">
            {title}
          </p>
        ) : (
          <div className="mx-auto my-1 h-px w-6 bg-white/10" />
        )}
        <nav className="mt-1.5 space-y-0.5">
          {items.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={isCompact ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex h-9 items-center rounded-lg text-[13px] font-medium transition-colors ${
                  isCompact ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                } ${
                  active
                    ? 'bg-white/12 font-semibold text-frf-ochre ring-1 ring-frf-ochre/25'
                    : 'text-frf-cream/80 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-frf-ochre' : 'text-frf-cream/65'}`}
                />
                {!isCompact && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>
    );
  }

  function renderSidebar(isCompact: boolean, isMobile = false) {
    return (
      <div className="flex h-full flex-col bg-frf-forest text-frf-cream">
        {/* Brand Header (compact h-12 to align with top console bar) */}
        <div
          className={`flex h-12 shrink-0 items-center border-b border-white/10 ${
            isCompact ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <Link
            href="/admin"
            onClick={() => setMobileOpen(false)}
            className="flex min-w-0 items-center gap-2"
            title="First Rain Farms Console"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-frf-ochre/20 font-heading text-xs font-bold text-frf-ochre ring-1 ring-frf-ochre/35">
              FR
            </span>
            {!isCompact && (
              <div className="min-w-0 leading-tight">
                <span className="block truncate font-heading text-[13px] font-bold text-frf-cream">
                  First Rain Farms
                </span>
                <span className="block truncate text-[10px] font-medium text-frf-cream/55">
                  Admin Console
                </span>
              </div>
            )}
          </Link>
          {isMobile && (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-frf-cream/80 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Vertical Navigation */}
        <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
          {renderNavGroup('Operations', OPS_NAV, isCompact)}
          {renderNavGroup('Configuration', CONFIG_NAV, isCompact)}
        </div>

        {/* Footer: Signed-in Admin + Quick Links */}
        <div className="border-t border-white/10 p-2.5 text-xs">
          <div
            className={`flex items-center rounded-lg bg-white/5 ${
              isCompact ? 'justify-center p-1.5' : 'gap-2 px-2.5 py-2'
            }`}
            title={isCompact ? `${userName} (${userEmail})` : undefined}
          >
            <UserCircle2 className="h-6 w-6 shrink-0 text-frf-ochre" />
            {!isCompact && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-frf-cream">{userName}</p>
                <p className="truncate text-[10px] text-frf-cream/60">{userEmail}</p>
              </div>
            )}
          </div>
          {!isCompact && (
            <div className="mt-2 flex items-center justify-between px-1 text-[11px] font-medium">
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-frf-ochre hover:underline"
              >
                Storefront
                <ExternalLink className="h-3 w-3" />
              </Link>
              <Link href="/account" className="text-frf-cream/70 hover:text-white">
                Account
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#FAF8F3] lg:flex">
      {/* Desktop Sticky Collapsible Left Sidebar */}
      <aside
        className={`hidden transition-[width] duration-150 lg:sticky lg:top-0 lg:block lg:h-screen lg:shrink-0 lg:border-r lg:border-frf-forest/15 ${
          collapsed ? 'lg:w-16' : 'lg:w-56'
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile Drawer Backdrop + Left Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-2xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw] shadow-2xl">
            {renderSidebar(false, true)}
          </aside>
        </div>
      )}

      {/* Right Full-Width Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Sticky Console Bar (Vercel/AWS-style breadcrumb + rail toggle + quick actions) */}
        <header className="sticky top-0 z-30 flex h-12 w-full items-center justify-between gap-3 border-b border-frf-forest/12 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            {/* Mobile Drawer Toggle */}
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-frf-forest/15 text-frf-forest hover:bg-frf-cream lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop Sidebar Collapse Toggle */}
            <button
              type="button"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((v) => !v)}
              className="hidden h-8 w-8 items-center justify-center rounded-md border border-frf-forest/12 text-frf-forest/75 hover:bg-frf-cream hover:text-frf-forest lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            {/* Breadcrumb */}
            <nav
              aria-label="Console breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-xs text-frf-forest/65"
            >
              <Link href="/admin" className="font-medium hover:text-frf-forest">
                Console
              </Link>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-frf-forest/40" />
              <span className="truncate font-semibold text-frf-forest">{activeItem.label}</span>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/admin/orders?queue=pending_payment"
              className="hidden rounded-md border border-frf-forest/15 bg-frf-cream/60 px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:border-frf-forest/35 sm:inline-flex"
            >
              Orders Queue
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-md border border-frf-forest/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Storefront
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </header>

        {/* Full-Width Edge-to-Edge Main Content */}
        <main className="w-full flex-1 px-4 py-5 sm:px-6 lg:px-7">{children}</main>
      </div>
    </div>
  );
}
