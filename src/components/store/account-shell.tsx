'use client';

import {
  Headphones,
  LayoutGrid,
  Mail,
  ShieldCheck,
  Store,
  Truck,
  UserCog,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogoutButton } from '@/components/auth/LogoutButton';
import {
  type AccountBadgeTone,
  formatAccountDate,
  getUserInitials,
} from '@/lib/account/dashboard-formatters';

export interface AccountShellUser {
  name: string;
  contactLabel: string;
  memberSinceIso: string | null;
  hasAdminAccess: boolean;
  hasStaffAccess: boolean;
  hasVendorAccess: boolean;
  supportEmail: string;
}

const BADGE_TONE_CLASSES: Record<AccountBadgeTone, string> = {
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-700/15',
  info: 'bg-sky-50 text-sky-800 ring-sky-700/15',
  warning: 'bg-amber-50 text-amber-800 ring-amber-700/20',
  danger: 'bg-rose-50 text-rose-800 ring-rose-700/15',
  neutral: 'bg-frf-cream/80 text-frf-forest/75 ring-frf-forest/12',
};

export function AccountStatusPill({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: AccountBadgeTone;
  icon?: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE_TONE_CLASSES[tone]}`}
    >
      {icon}
      {label}
    </span>
  );
}

export function AccountSectionHeader({
  title,
  subtitle,
  count,
  action,
}: {
  title: string;
  subtitle?: string;
  count?: number;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="font-heading text-lg font-bold tracking-tight text-frf-forest sm:text-xl">
            {title}
          </h2>
          {typeof count === 'number' && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-frf-cream px-1.5 text-[11px] font-semibold tabular-nums text-frf-forest/80 ring-1 ring-inset ring-frf-forest/10">
              {count}
            </span>
          )}
        </div>
        {subtitle && <p className="mt-0.5 text-xs text-frf-forest/65 sm:text-sm">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function AccountShell({
  user,
  basePath = '/account',
  children,
}: {
  user: AccountShellUser;
  basePath?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const overviewHref = basePath;
  const profileHref = `${basePath}/profile`;

  const isOverviewActive = pathname === overviewHref;
  const isProfileActive =
    pathname === profileHref || pathname.startsWith(`${profileHref}/`);

  const primaryNav = [
    {
      href: overviewHref,
      label: 'Overview & Orders',
      shortLabel: 'Overview',
      icon: LayoutGrid,
      active: isOverviewActive,
    },
    {
      href: profileHref,
      label: 'Profile & Addresses',
      shortLabel: 'Profile & Addresses',
      icon: UserCog,
      active: isProfileActive,
    },
  ];

  const utilityNav = [
    { href: '/track', label: 'Track Package', icon: Truck },
    { href: '/shop', label: 'Browse Harvests', icon: Store },
  ];

  const workspaceLinks = [
    ...(user.hasAdminAccess
      ? [{ href: '/admin', label: 'Admin Console', icon: ShieldCheck }]
      : []),
    ...(user.hasStaffAccess
      ? [{ href: '/staff', label: 'Staff Desk', icon: Headphones }]
      : []),
    ...(user.hasVendorAccess
      ? [{ href: '/vendor', label: 'Vendor Console', icon: Store }]
      : []),
  ];

  const initials = getUserInitials(user.name);
  const memberSince = user.memberSinceIso ? formatAccountDate(user.memberSinceIso) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Mobile & Tablet Account Header + Navigation (< lg) */}
      <div className="mb-6 rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs lg:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-frf-cream font-heading text-sm font-bold text-frf-forest ring-1 ring-inset ring-frf-forest/10"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate font-heading text-base font-bold text-frf-forest">
                {user.name}
              </p>
              {user.contactLabel && (
                <p className="truncate text-xs text-frf-forest/65">{user.contactLabel}</p>
              )}
            </div>
          </div>

          <LogoutButton variant="outline" label="Log out" redirectTo="/login" />
        </div>

        <nav
          aria-label="Account sections"
          className="mt-4 flex flex-wrap items-center gap-2 border-t border-frf-forest/10 pt-3"
        >
          {primaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  item.active
                    ? 'bg-frf-cream text-frf-forest ring-1 ring-inset ring-frf-terracotta/30'
                    : 'text-frf-forest/75 hover:bg-frf-ivory hover:text-frf-forest'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    item.active ? 'text-frf-terracotta' : 'text-frf-forest/50'
                  }`}
                />
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}

          {workspaceLinks.map((ws) => {
            const Icon = ws.icon;
            return (
              <Link
                key={ws.href}
                href={ws.href}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-frf-forest/15 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta/50 hover:bg-frf-ivory"
              >
                <Icon className="h-4 w-4 shrink-0 text-frf-terracotta" />
                <span>{ws.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Desktop 2-Column Dashboard Grid (Sidebar + Main Workspace) */}
      <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <aside className="hidden lg:sticky lg:top-24 lg:block">
          <div className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            {/* Member Identity */}
            <div className="border-b border-frf-forest/10 p-4">
              <div className="flex items-center gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-frf-cream font-heading text-sm font-bold text-frf-forest ring-1 ring-inset ring-frf-forest/10"
                >
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-heading text-sm font-bold text-frf-forest">
                    {user.name}
                  </p>
                  {user.contactLabel && (
                    <p className="truncate text-xs text-frf-forest/65">{user.contactLabel}</p>
                  )}
                </div>
              </div>
              {memberSince && (
                <p className="mt-2.5 text-[11px] text-frf-forest/55">
                  Member since {memberSince}
                </p>
              )}
            </div>

            {/* Primary Navigation */}
            <div className="space-y-4 p-3">
              <div>
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-frf-forest/50">
                  My Account
                </p>
                <nav aria-label="Account navigation" className="mt-1.5 space-y-1">
                  {primaryNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={item.active ? 'page' : undefined}
                        className={`flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors ${
                          item.active
                            ? 'bg-frf-cream font-semibold text-frf-forest ring-1 ring-inset ring-frf-terracotta/25'
                            : 'font-medium text-frf-forest/75 hover:bg-frf-ivory hover:text-frf-forest'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            item.active ? 'text-frf-terracotta' : 'text-frf-forest/45'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <div className="border-t border-frf-forest/8 pt-3">
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-frf-forest/50">
                  Quick Links
                </p>
                <nav aria-label="Storefront shortcuts" className="mt-1.5 space-y-1">
                  {utilityNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-frf-forest/75 transition-colors hover:bg-frf-ivory hover:text-frf-forest"
                      >
                        <Icon className="h-4 w-4 shrink-0 text-frf-forest/45" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>

              {workspaceLinks.length > 0 && (
                <div className="border-t border-frf-forest/8 pt-3">
                  <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-frf-forest/50">
                    Workspaces
                  </p>
                  <nav aria-label="Team workspaces" className="mt-1.5 space-y-1">
                    {workspaceLinks.map((ws) => {
                      const Icon = ws.icon;
                      return (
                        <Link
                          key={ws.href}
                          href={ws.href}
                          className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-frf-forest/80 transition-colors hover:bg-frf-cream/60 hover:text-frf-forest"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-frf-terracotta" />
                          <span className="truncate">{ws.label}</span>
                        </Link>
                      );
                    })}
                  </nav>
                </div>
              )}
            </div>

            {/* Sidebar Footer: Support + Sign Out */}
            <div className="space-y-2.5 border-t border-frf-forest/10 bg-frf-ivory/70 p-3">
              <a
                href={`mailto:${user.supportEmail}`}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-frf-forest/70 transition-colors hover:bg-white hover:text-frf-terracotta"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
                <span className="truncate">{user.supportEmail}</span>
              </a>
              <LogoutButton
                variant="outline"
                label="Log out"
                redirectTo="/login"
                className="w-full"
              />
            </div>
          </div>
        </aside>

        {/* Main Content Workspace */}
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
