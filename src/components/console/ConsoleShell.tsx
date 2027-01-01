'use client';

import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  CheckSquare,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FolderTree,
  Headphones,
  Image as ImageIcon,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  ScrollText,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Store,
  Truck,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { LogoutButton } from '@/components/auth/LogoutButton';
import {
  type ConsoleIconKey,
  type ConsoleNavGroup,
  type ConsoleNavItem,
} from '@/lib/console/navigation';

const ICON_MAP: Record<ConsoleIconKey, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  products: Package,
  categories: FolderTree,
  media: ImageIcon,
  orders: ShoppingBag,
  returns: RotateCcw,
  payments: CreditCard,
  vendors: Store,
  shipping: MapPin,
  customers: Users,
  inventory: Boxes,
  marketing: Megaphone,
  reports: BarChart3,
  staff: Users,
  audit: ScrollText,
  settings: SlidersHorizontal,
  guide: BookOpen,
  approvals: CheckSquare,
  fulfillment: Truck,
  support: Headphones,
  payouts: Wallet,
  profile: Store,
  reviews: Star,
  seasonal_interest: Bell,
};

export interface ConsoleSwitcherLink {
  href: string;
  label: string;
  active?: boolean;
}

export function ConsoleShell({
  consoleName,
  rootHref,
  navGroups,
  userName,
  userEmail,
  roleLabel,
  consoleLinks,
  children,
}: {
  consoleName: string;
  consoleShortCode?: string;
  rootHref: string;
  navGroups: ConsoleNavGroup[];
  userName: string;
  userEmail: string;
  roleLabel: string;
  consoleLinks?: ConsoleSwitcherLink[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const consoleBadge =
    rootHref === '/admin' ? 'Admin' : rootHref === '/vendor' ? 'Vendor' : 'Staff';

  const allItems = navGroups.flatMap((g) => g.items);

  function isActive(item: ConsoleNavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  // Build readable breadcrumbs from pathname segments
  const activeItem = allItems.find((item) => isActive(item));
  const extraSegments = (() => {
    if (!activeItem || pathname === activeItem.href) return [];
    const rest = pathname.slice(activeItem.href.length).split('/').filter(Boolean);
    return rest.map((seg) => {
      if (seg === 'create') return 'Create';
      if (seg === 'edit') return 'Edit';
      if (seg === 'invite') return 'Invite';
      if (/^[0-9a-f-]{36}$/i.test(seg)) return `#${seg.slice(0, 8)}`;
      return seg.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    });
  })();

  function renderSidebar(isCompact: boolean, isMobile = false) {
    return (
      <div className="flex h-full flex-col bg-white text-stone-800">
        {/* Brand Header */}
        <div
          className={`flex h-12 shrink-0 items-center border-b border-stone-200/80 ${
            isCompact ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <Link
            href={rootHref}
            onClick={() => setMobileOpen(false)}
            className="flex min-w-0 items-center gap-2"
            title={`First Rain Farms — ${consoleName}`}
          >
            {isCompact ? (
              <Image
                src="/brand/logos/logo-circular-icon.webp"
                alt="First Rain Farms"
                width={32}
                height={32}
                priority
                className="h-8 w-8 shrink-0"
              />
            ) : (
              <>
                <Image
                  src="/brand/logos/logo-horizontal-light.webp"
                  alt="First Rain Farms"
                  width={140}
                  height={35}
                  priority
                  className="h-7 w-auto shrink-0"
                />
                <span className="rounded bg-[#F4EEE1] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-frf-terracotta ring-1 ring-frf-terracotta/20">
                  {consoleBadge}
                </span>
              </>
            )}
          </Link>
          {isMobile && (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
          {navGroups.map((group) => (
            <div key={group.title}>
              {!isCompact ? (
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                  {group.title}
                </p>
              ) : (
                <div className="mx-auto my-1 h-px w-6 bg-stone-200" />
              )}
              <nav className="mt-1 space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(item);
                  const Icon = ICON_MAP[item.icon];
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={isCompact ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`flex h-9 items-center rounded-lg text-[13px] font-medium transition-colors ${
                        isCompact ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
                      } ${
                        active
                          ? 'bg-[#F4EEE1] font-semibold text-stone-950 ring-1 ring-frf-terracotta/25'
                          : 'text-stone-600 hover:bg-stone-100/80 hover:text-stone-900'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-frf-terracotta' : 'text-stone-400'
                          }`}
                        />
                        {!isCompact && <span className="truncate">{item.label}</span>}
                      </span>
                      {!isCompact && typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span className="rounded-full bg-frf-terracotta/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-frf-terracotta">
                          {item.badgeCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        {/* Footer: Identity & Quick Links */}
        <div className="border-t border-stone-200/80 bg-stone-50/70 p-2.5 text-xs">
          <div
            className={`flex items-center rounded-lg bg-white ring-1 ring-stone-200/80 ${
              isCompact ? 'justify-center p-1.5' : 'gap-2 px-2.5 py-2'
            }`}
            title={isCompact ? `${userName} (${roleLabel})` : undefined}
          >
            <UserCircle2 className="h-6 w-6 shrink-0 text-frf-terracotta" />
            {!isCompact && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-stone-900">{userName}</p>
                <p className="truncate text-[10px] text-stone-500">
                  {roleLabel} · {userEmail}
                </p>
              </div>
            )}
          </div>
          {!isCompact ? (
            <div className="mt-2 flex items-center justify-between px-1 text-[11px] font-medium">
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-frf-terracotta hover:underline"
              >
                Storefront
                <ExternalLink className="h-3 w-3" />
              </Link>
              <div className="flex items-center gap-2.5">
                <Link href="/account/profile" className="text-stone-500 hover:text-stone-900">
                  Profile
                </Link>
                <LogoutButton variant="subtle" label="Log out" redirectTo="/login" />
              </div>
            </div>
          ) : (
            <div className="mt-1.5 flex justify-center">
              <LogoutButton variant="icon" label="Log out" redirectTo="/login" />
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
        className={`hidden transition-[width] duration-150 lg:sticky lg:top-0 lg:block lg:h-screen lg:shrink-0 lg:border-r lg:border-stone-200 ${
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
        {/* Sticky 48px Utility Header (Vercel/AWS Console style) */}
        <header className="sticky top-0 z-30 flex h-12 w-full items-center justify-between gap-3 border-b border-frf-forest/12 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-frf-forest/15 text-frf-forest hover:bg-frf-cream lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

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

            {/* Hierarchical Breadcrumb */}
            <nav
              aria-label="Console breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-xs text-frf-forest/65"
            >
              <Link href={rootHref} className="shrink-0 font-medium hover:text-frf-forest">
                {consoleName}
              </Link>
              {activeItem && activeItem.href !== rootHref && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-frf-forest/40" />
                  <Link
                    href={activeItem.href}
                    className={`truncate ${
                      extraSegments.length === 0
                        ? 'font-semibold text-frf-forest'
                        : 'font-medium hover:text-frf-forest'
                    }`}
                  >
                    {activeItem.label}
                  </Link>
                </>
              )}
              {extraSegments.map((seg, idx) => (
                <span key={`${seg}-${idx}`} className="flex min-w-0 items-center gap-1.5">
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-frf-forest/40" />
                  <span
                    className={`truncate ${
                      idx === extraSegments.length - 1 ? 'font-semibold text-frf-forest' : ''
                    }`}
                  >
                    {seg}
                  </span>
                </span>
              ))}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {consoleLinks &&
              consoleLinks.length > 1 &&
              consoleLinks.map((cl) => (
                <Link
                  key={cl.href}
                  href={cl.href}
                  className={`hidden rounded-md px-2.5 py-1 text-[11px] font-semibold transition sm:inline-flex ${
                    cl.active
                      ? 'bg-frf-forest text-frf-cream'
                      : 'border border-frf-forest/15 bg-white text-frf-forest hover:bg-frf-cream'
                  }`}
                >
                  {cl.label}
                </Link>
              ))}
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-md border border-frf-forest/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Storefront
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </header>

        {/* Full-Width Edge-to-Edge Workspace */}
        <main className="w-full flex-1 px-4 py-5 sm:px-6 lg:px-7">{children}</main>
      </div>
    </div>
  );
}
