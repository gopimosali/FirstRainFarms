export const PERMISSIONS = {
  // Catalog & Media
  PRODUCTS_READ: 'products:read',
  PRODUCTS_WRITE: 'products:write',
  PRODUCTS_APPROVE: 'products:approve',
  CATEGORIES_MANAGE: 'categories:manage',
  MEDIA_MANAGE: 'media:manage',
  INVENTORY_ADJUST: 'inventory:adjust',
  // Sales, Orders & Customers
  ORDERS_READ: 'orders:read',
  ORDERS_FULFILL: 'orders:fulfill',
  PAYMENTS_VERIFY: 'payments:verify',
  ORDERS_REFUND: 'orders:refund',
  CLAIMS_RESOLVE: 'claims:resolve',
  SHIPPING_MANAGE: 'shipping:manage',
  CUSTOMERS_READ: 'customers:read',
  // Vendors & Finance
  VENDORS_MANAGE: 'vendors:manage',
  PAYOUTS_EXECUTE: 'payouts:execute',
  REPORTS_VIEW: 'reports:view',
  // Marketing & Reviews
  PROMOTIONS_MANAGE: 'promotions:manage',
  REVIEWS_MODERATE: 'reviews:moderate',
  // Access, Settings & Compliance
  SETTINGS_MANAGE: 'settings:manage',
  USERS_MANAGE: 'users:manage',
  AUDIT_READ: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const ALL_PERMISSIONS = new Set<string>(Object.values(PERMISSIONS));

export const PERMISSION_GROUPS: Array<{
  group: string;
  items: Array<{ key: Permission; label: string; description: string }>;
}> = [
  {
    group: 'Catalog & Media',
    items: [
      { key: PERMISSIONS.PRODUCTS_READ, label: 'Read Catalog', description: 'View products, variants, categories, and harvest batches' },
      { key: PERMISSIONS.PRODUCTS_WRITE, label: 'Edit Products', description: 'Create and edit products and variants in the Product Editor' },
      { key: PERMISSIONS.PRODUCTS_APPROVE, label: 'Approve Catalog', description: 'Approve, reject, archive, or bulk-publish products' },
      { key: PERMISSIONS.CATEGORIES_MANAGE, label: 'Manage Categories', description: 'Create, edit, and organize global storefront categories' },
      { key: PERMISSIONS.MEDIA_MANAGE, label: 'Manage Media Library', description: 'Upload R2 images, edit alt text, and curate media assets' },
      { key: PERMISSIONS.INVENTORY_ADJUST, label: 'Adjust Inventory', description: 'Restock harvest batches and log stock adjustments' },
    ],
  },
  {
    group: 'Sales, Orders & Customers',
    items: [
      { key: PERMISSIONS.ORDERS_READ, label: 'Read Orders', description: 'View orders, fulfillment timelines, and GST/Export invoices' },
      { key: PERMISSIONS.ORDERS_FULFILL, label: 'Fulfill Orders', description: 'Pack orders, record courier AWBs, and mark shipments delivered' },
      { key: PERMISSIONS.PAYMENTS_VERIFY, label: 'Verify Payments', description: 'View payment ledger, confirm manual UPI/Bank UTRs & cancel unpaid orders' },
      { key: PERMISSIONS.ORDERS_REFUND, label: 'Issue Refunds', description: 'Process Razorpay/wallet refunds & GST credit notes (step-up)' },
      { key: PERMISSIONS.CLAIMS_RESOLVE, label: 'Resolve Claims', description: 'Review breakage/leakage claims and approve replacements/credits' },
      { key: PERMISSIONS.SHIPPING_MANAGE, label: 'Manage Shipping', description: 'Manage courier rules, PIN serviceability & weekly export batches' },
      { key: PERMISSIONS.CUSTOMERS_READ, label: 'Read Customers', description: 'View customer directory, profiles, addresses & wallet balances' },
    ],
  },
  {
    group: 'Vendors & Finance',
    items: [
      { key: PERMISSIONS.VENDORS_MANAGE, label: 'Manage Vendors', description: 'Onboard, approve, suspend vendors & configure commissions / FSSAI' },
      { key: PERMISSIONS.PAYOUTS_EXECUTE, label: 'Execute Payouts', description: 'Settle vendor ledger balances & record payout UTRs (step-up)' },
      { key: PERMISSIONS.REPORTS_VIEW, label: 'View Reports', description: 'Access revenue analytics, GST packs & CSV exports' },
    ],
  },
  {
    group: 'Marketing & Reviews',
    items: [
      { key: PERMISSIONS.PROMOTIONS_MANAGE, label: 'Manage Promotions', description: 'Create and toggle coupons, discounts & seasonal campaigns' },
      { key: PERMISSIONS.REVIEWS_MODERATE, label: 'Moderate Reviews', description: 'Approve, hide, or review verified-buyer product ratings' },
    ],
  },
  {
    group: 'Access, Settings & Compliance',
    items: [
      { key: PERMISSIONS.SETTINGS_MANAGE, label: 'Manage Store Settings', description: 'Edit announcement bar, UPI/Bank details & support contacts' },
      { key: PERMISSIONS.USERS_MANAGE, label: 'Manage Staff & Access', description: 'Invite staff, edit permissions & revoke sessions (step-up)' },
      { key: PERMISSIONS.AUDIT_READ, label: 'Read Audit Logs', description: 'Inspect immutable privileged activity logs' },
    ],
  },
];

export const ROLE_TEMPLATES: Record<string, { label: string; description: string; permissions: Permission[] }> = {
  super_admin: {
    label: 'Super Admin',
    description: 'Full unrestricted platform, finance, store settings, security & access control',
    permissions: Object.values(PERMISSIONS),
  },
  administrator: {
    label: 'Administrator',
    description: 'Platform-wide operations & store settings without step-up payouts/refunds/RBAC',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
      PERMISSIONS.PRODUCTS_APPROVE,
      PERMISSIONS.CATEGORIES_MANAGE,
      PERMISSIONS.MEDIA_MANAGE,
      PERMISSIONS.INVENTORY_ADJUST,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
      PERMISSIONS.PAYMENTS_VERIFY,
      PERMISSIONS.CLAIMS_RESOLVE,
      PERMISSIONS.SHIPPING_MANAGE,
      PERMISSIONS.CUSTOMERS_READ,
      PERMISSIONS.VENDORS_MANAGE,
      PERMISSIONS.PROMOTIONS_MANAGE,
      PERMISSIONS.REVIEWS_MODERATE,
      PERMISSIONS.REPORTS_VIEW,
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.AUDIT_READ,
    ],
  },
  catalog_manager: {
    label: 'Catalog Manager',
    description: 'Manage products, categories, variants, media library & harvest stock',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
      PERMISSIONS.PRODUCTS_APPROVE,
      PERMISSIONS.CATEGORIES_MANAGE,
      PERMISSIONS.MEDIA_MANAGE,
      PERMISSIONS.INVENTORY_ADJUST,
    ],
  },
  catalog_reviewer: {
    label: 'Catalog Reviewer',
    description: 'Moderate vendor product submissions & customer reviews',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_APPROVE,
      PERMISSIONS.REVIEWS_MODERATE,
    ],
  },
  order_manager: {
    label: 'Order Manager',
    description: 'Oversee orders, manual UPI payment verification, fulfillment, shipping & customers',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
      PERMISSIONS.PAYMENTS_VERIFY,
      PERMISSIONS.SHIPPING_MANAGE,
      PERMISSIONS.CLAIMS_RESOLVE,
      PERMISSIONS.CUSTOMERS_READ,
    ],
  },
  fulfillment_staff: {
    label: 'Fulfillment Staff',
    description: 'Pack paid orders, record courier AWBs & manage inventory batches (no payment verification)',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
      PERMISSIONS.INVENTORY_ADJUST,
      PERMISSIONS.SHIPPING_MANAGE,
    ],
  },
  customer_support: {
    label: 'Customer Support',
    description: 'Assist buyers, inspect customer profiles, resolve breakage claims & moderate reviews',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.CLAIMS_RESOLVE,
      PERMISSIONS.CUSTOMERS_READ,
      PERMISSIONS.REVIEWS_MODERATE,
    ],
  },
  finance_manager: {
    label: 'Finance Manager',
    description: 'Verify manual payments, issue refunds, execute vendor payouts, GST reports & audit logs',
    permissions: [
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.PAYMENTS_VERIFY,
      PERMISSIONS.ORDERS_REFUND,
      PERMISSIONS.PAYOUTS_EXECUTE,
      PERMISSIONS.REPORTS_VIEW,
      PERMISSIONS.AUDIT_READ,
    ],
  },
  marketing_manager: {
    label: 'Marketing Manager',
    description: 'Campaigns, coupons, media assets, review moderation & analytics',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.MEDIA_MANAGE,
      PERMISSIONS.PROMOTIONS_MANAGE,
      PERMISSIONS.REVIEWS_MODERATE,
      PERMISSIONS.REPORTS_VIEW,
    ],
  },
  // Legacy template aliases kept for backward compatibility with existing invites
  catalog_staff: {
    label: 'Catalog Staff',
    description: 'Catalog editing, approval, categories, media & promotions',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
      PERMISSIONS.PRODUCTS_APPROVE,
      PERMISSIONS.CATEGORIES_MANAGE,
      PERMISSIONS.MEDIA_MANAGE,
      PERMISSIONS.INVENTORY_ADJUST,
      PERMISSIONS.PROMOTIONS_MANAGE,
    ],
  },
  ops_staff: {
    label: 'Operations Staff',
    description: 'Order fulfillment, shipping & inventory',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
      PERMISSIONS.SHIPPING_MANAGE,
      PERMISSIONS.INVENTORY_ADJUST,
    ],
  },
  finance_staff: {
    label: 'Finance Staff',
    description: 'Payment verification, refunds, payouts & financial reporting',
    permissions: [
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.PAYMENTS_VERIFY,
      PERMISSIONS.ORDERS_REFUND,
      PERMISSIONS.PAYOUTS_EXECUTE,
      PERMISSIONS.REPORTS_VIEW,
    ],
  },
  support: {
    label: 'Support Staff',
    description: 'Orders read, customer lookup, claim resolution & review moderation',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.CLAIMS_RESOLVE,
      PERMISSIONS.CUSTOMERS_READ,
      PERMISSIONS.REVIEWS_MODERATE,
    ],
  },
  vendor: {
    label: 'Vendor (Own Data Scoped)',
    description: 'Strictly scoped to own village products, media, orders & statements',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
      PERMISSIONS.MEDIA_MANAGE,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
    ],
  },
};

export function validatePermissions(input: string[]): Permission[] {
  const invalid = input.filter((p) => !ALL_PERMISSIONS.has(p));
  if (invalid.length > 0) {
    throw new Error(`Invalid permission keys: ${invalid.join(', ')}`);
  }
  return Array.from(new Set(input)) as Permission[];
}
