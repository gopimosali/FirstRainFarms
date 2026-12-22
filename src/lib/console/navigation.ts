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
  | 'customers'
  | 'inventory'
  | 'marketing'
  | 'reports'
  | 'staff'
  | 'audit'
  | 'settings'
  | 'approvals'
  | 'fulfillment'
  | 'support'
  | 'payouts'
  | 'profile';

export interface ConsoleNavItem {
  href: string;
  label: string;
  icon: ConsoleIconKey;
  exact?: boolean;
  requiredPermission?: Permission;
  badgeCount?: number;
}

export interface ConsoleNavGroup {
  title: string;
  items: ConsoleNavItem[];
}

export function buildAdminNavGroups(
  permissions: Set<Permission>,
  badges?: { pendingOrders?: number; pendingApprovals?: number; openClaims?: number },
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
          requiredPermission: 'products:read',
        },
        {
          href: '/admin/media',
          label: 'Media Library',
          icon: 'media',
          requiredPermission: 'products:read',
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
          requiredPermission: 'orders:read',
          badgeCount: badges?.openClaims,
        },
        {
          href: '/admin/payments',
          label: 'Payments & Invoices',
          icon: 'payments',
          requiredPermission: 'orders:read',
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
          href: '/admin/customers',
          label: 'Customers',
          icon: 'customers',
          requiredPermission: 'orders:read',
        },
        {
          href: '/admin/inventory',
          label: 'Inventory & Batches',
          icon: 'inventory',
          requiredPermission: 'products:read',
        },
        {
          href: '/admin/marketing',
          label: 'Marketing & Reviews',
          icon: 'marketing',
          requiredPermission: 'promotions:manage',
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
          label: 'Staff & Permissions',
          icon: 'staff',
          requiredPermission: 'users:manage',
        },
        {
          href: '/admin/audit',
          label: 'Audit Logs',
          icon: 'audit',
          requiredPermission: 'audit:read',
        },
        {
          href: '/admin/settings',
          label: 'Store Settings',
          icon: 'settings',
          requiredPermission: 'vendors:manage',
        },
      ],
    },
  ];

  return rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.requiredPermission || permissions.has(item.requiredPermission),
      ),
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
          label: 'Catalog Moderation',
          icon: 'approvals',
          requiredPermission: 'products:approve',
          badgeCount: badges?.pendingApprovals,
        },
        {
          href: '/staff/fulfillment',
          label: 'Order Fulfillment',
          icon: 'fulfillment',
          requiredPermission: 'orders:fulfill',
          badgeCount: badges?.readyToShip,
        },
        {
          href: '/staff/support',
          label: 'Support & Claims',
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
          label: 'Catalog Explorer',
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
          label: 'Batch Inventory',
          icon: 'inventory',
          requiredPermission: 'products:read',
        },
      ],
    },
  ];

  return rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.requiredPermission || permissions.has(item.requiredPermission),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function buildVendorNavGroups(badges?: { pendingOrders?: number }): ConsoleNavGroup[] {
  return [
    {
      title: 'Overview',
      items: [{ href: '/vendor', label: 'Dashboard', icon: 'dashboard', exact: true }],
    },
    {
      title: 'Catalog & Media',
      items: [
        { href: '/vendor/products', label: 'My Products', icon: 'products' },
        { href: '/vendor/media', label: 'Media Library', icon: 'media' },
      ],
    },
    {
      title: 'Orders & Earnings',
      items: [
        {
          href: '/vendor/orders',
          label: 'My Orders',
          icon: 'orders',
          badgeCount: badges?.pendingOrders,
        },
        { href: '/vendor/payouts', label: 'Earnings & Statements', icon: 'payouts' },
      ],
    },
    {
      title: 'Account',
      items: [{ href: '/vendor/profile', label: 'Farm Profile', icon: 'profile' }],
    },
  ];
}
