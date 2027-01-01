import { type Permission } from '@/lib/auth/permissions';

export type ConsoleIconKey =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'media'
  | 'orders'
  | 'returns'
  | 'payments'
  | 'vendors'
  | 'shipping'
  | 'customers'
  | 'inventory'
  | 'marketing'
  | 'reports'
  | 'staff'
  | 'audit'
  | 'settings'
  | 'guide'
  | 'approvals'
  | 'fulfillment'
  | 'support'
  | 'payouts'
  | 'profile'
  | 'reviews'
  | 'seasonal_interest';

export interface ConsoleNavItem {
  href: string;
  label: string;
  icon: ConsoleIconKey;
  exact?: boolean;
  requiredPermission?: Permission;
  requiredAnyPermission?: Permission[];
  badgeCount?: number;
}

export interface ConsoleNavGroup {
  title: string;
  items: ConsoleNavItem[];
}

function hasItemAccess(item: ConsoleNavItem, permissions: Set<Permission>): boolean {
  if (item.requiredAnyPermission && item.requiredAnyPermission.length > 0) {
    return item.requiredAnyPermission.some((p) => permissions.has(p));
  }
  if (item.requiredPermission) {
    return permissions.has(item.requiredPermission);
  }
  return true;
}

export function buildAdminNavGroups(
  permissions: Set<Permission>,
  badges?: {
    pendingOrders?: number;
    pendingApprovals?: number;
    openClaims?: number;
    pendingReviews?: number;
    pendingSeasonalInterest?: number;
  },
): ConsoleNavGroup[] {
  const rawGroups: ConsoleNavGroup[] = [
    {
      title: 'Overview',
      items: [
        { href: '/admin', label: 'Dashboard', icon: 'dashboard', exact: true },
      ],
    },
    {
      title: 'Catalog & Media',
      items: [
        {
          href: '/admin/products',
          label: 'Products',
          icon: 'products',
          requiredPermission: 'products:read',
          badgeCount: badges?.pendingApprovals,
        },
        {
          href: '/admin/categories',
          label: 'Categories',
          icon: 'categories',
          requiredAnyPermission: ['products:read', 'categories:manage'],
        },
        {
          href: '/admin/media',
          label: 'Photos & Media',
          icon: 'media',
          requiredAnyPermission: ['products:read', 'media:manage'],
        },
      ],
    },
    {
      title: 'Sales & Orders',
      items: [
        {
          href: '/admin/orders',
          label: 'Orders',
          icon: 'orders',
          requiredPermission: 'orders:read',
          badgeCount: badges?.pendingOrders,
        },
        {
          href: '/admin/returns',
          label: 'Returns & Claims',
          icon: 'returns',
          requiredAnyPermission: ['orders:read', 'claims:resolve'],
          badgeCount: badges?.openClaims,
        },
        {
          href: '/admin/payments',
          label: 'Payments & Invoices',
          icon: 'payments',
          requiredPermission: 'payments:verify',
        },
      ],
    },
    {
      title: 'Commerce Ops',
      items: [
        {
          href: '/admin/vendors',
          label: 'Vendors',
          icon: 'vendors',
          requiredPermission: 'vendors:manage',
        },
        {
          href: '/admin/shipping',
          label: 'Delivery Zones',
          icon: 'shipping',
          requiredPermission: 'shipping:manage',
        },
        {
          href: '/admin/customers',
          label: 'Customers',
          icon: 'customers',
          requiredPermission: 'customers:read',
        },
        {
          href: '/admin/seasonal-interest',
          label: 'Seasonal Interest',
          icon: 'seasonal_interest',
          requiredPermission: 'customers:read',
          badgeCount: badges?.pendingSeasonalInterest,
        },
        {
          href: '/admin/inventory',
          label: 'Stock & Batches',
          icon: 'inventory',
          requiredAnyPermission: ['products:read', 'inventory:adjust'],
        },
        {
          href: '/admin/marketing',
          label: 'Coupons & Offers',
          icon: 'marketing',
          requiredAnyPermission: ['promotions:manage', 'reviews:moderate'],
        },
        {
          href: '/admin/reviews',
          label: 'Customer Reviews',
          icon: 'reviews',
          requiredPermission: 'reviews:moderate',
          badgeCount: badges?.pendingReviews,
        },
        {
          href: '/admin/reports',
          label: 'Reports & Analytics',
          icon: 'reports',
          requiredPermission: 'reports:view',
        },
      ],
    },
    {
      title: 'Access & System',
      items: [
        {
          href: '/admin/staff',
          label: 'Team & Access',
          icon: 'staff',
          requiredPermission: 'users:manage',
        },
        {
          href: '/admin/audit',
          label: 'Activity Log',
          icon: 'audit',
          requiredPermission: 'audit:read',
        },
        {
          href: '/admin/settings',
          label: 'Store Settings',
          icon: 'settings',
          requiredPermission: 'settings:manage',
        },
        {
          href: '/admin/guide',
          label: 'User Guide',
          icon: 'guide',
        },
      ],
    },
  ];

  return rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => hasItemAccess(item, permissions)),
    }))
    .filter((group) => group.items.length > 0);
}

export function buildStaffNavGroups(
  permissions: Set<Permission>,
  badges?: { pendingApprovals?: number; readyToShip?: number; openClaims?: number },
): ConsoleNavGroup[] {
  const rawGroups: ConsoleNavGroup[] = [
    {
      title: 'Workspace',
      items: [
        { href: '/staff', label: 'Operations Desk', icon: 'dashboard', exact: true },
      ],
    },
    {
      title: 'Operational Queues',
      items: [
        {
          href: '/staff/approvals',
          label: 'Product Approvals',
          icon: 'approvals',
          requiredPermission: 'products:approve',
          badgeCount: badges?.pendingApprovals,
        },
        {
          href: '/staff/fulfillment',
          label: 'Pack & Ship Orders',
          icon: 'fulfillment',
          requiredPermission: 'orders:fulfill',
          badgeCount: badges?.readyToShip,
        },
        {
          href: '/staff/support',
          label: 'Customer Claims',
          icon: 'support',
          requiredPermission: 'claims:resolve',
          badgeCount: badges?.openClaims,
        },
      ],
    },
    {
      title: 'Quick Access',
      items: [
        {
          href: '/admin/products',
          label: 'All Products',
          icon: 'products',
          requiredPermission: 'products:read',
        },
        {
          href: '/admin/orders',
          label: 'All Orders',
          icon: 'orders',
          requiredPermission: 'orders:read',
        },
        {
          href: '/admin/inventory',
          label: 'Stock & Batches',
          icon: 'inventory',
          requiredAnyPermission: ['products:read', 'inventory:adjust'],
        },
        {
          href: '/admin/reviews',
          label: 'Customer Reviews',
          icon: 'reviews',
          requiredPermission: 'reviews:moderate',
        },
        {
          href: '/admin/guide',
          label: 'User Guide',
          icon: 'guide',
        },
      ],
    },
  ];

  return rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => hasItemAccess(item, permissions)),
    }))
    .filter((group) => group.items.length > 0);
}

export function buildVendorNavGroups(
  permissions: Set<Permission>,
  badges?: { pendingOrders?: number },
): ConsoleNavGroup[] {
  const rawGroups: ConsoleNavGroup[] = [
    {
      title: 'Overview',
      items: [{ href: '/vendor', label: 'Dashboard', icon: 'dashboard', exact: true }],
    },
    {
      title: 'Catalog & Media',
      items: [
        {
          href: '/vendor/products',
          label: 'My Products',
          icon: 'products',
          requiredPermission: 'products:read',
        },
        {
          href: '/vendor/media',
          label: 'Photos & Media',
          icon: 'media',
          requiredAnyPermission: ['products:read', 'media:manage'],
        },
        {
          href: '/vendor/reviews',
          label: 'Customer Reviews',
          icon: 'reviews',
          requiredPermission: 'products:read',
        },
      ],
    },
    {
      title: 'Orders & Earnings',
      items: [
        {
          href: '/vendor/orders',
          label: 'My Orders',
          icon: 'orders',
          requiredPermission: 'orders:read',
          badgeCount: badges?.pendingOrders,
        },
        {
          href: '/vendor/payouts',
          label: 'Earnings & Statements',
          icon: 'payouts',
          requiredPermission: 'orders:read',
        },
      ],
    },
    {
      title: 'Account',
      items: [{ href: '/vendor/profile', label: 'Farm Profile', icon: 'profile' }],
    },
  ];

  return rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => hasItemAccess(item, permissions)),
    }))
    .filter((group) => group.items.length > 0);
}
