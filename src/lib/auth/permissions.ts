export const PERMISSIONS = {
  PRODUCTS_READ: 'products:read',
  PRODUCTS_WRITE: 'products:write',
  PRODUCTS_APPROVE: 'products:approve',
  INVENTORY_ADJUST: 'inventory:adjust',
  ORDERS_READ: 'orders:read',
  ORDERS_FULFILL: 'orders:fulfill',
  ORDERS_REFUND: 'orders:refund',
  CLAIMS_RESOLVE: 'claims:resolve',
  SHIPPING_MANAGE: 'shipping:manage',
  VENDORS_MANAGE: 'vendors:manage',
  PAYOUTS_EXECUTE: 'payouts:execute',
  PROMOTIONS_MANAGE: 'promotions:manage',
  REPORTS_VIEW: 'reports:view',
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
      { key: PERMISSIONS.PRODUCTS_READ, label: 'Read Catalog', description: 'View products, categories, variants, and media' },
      { key: PERMISSIONS.PRODUCTS_WRITE, label: 'Edit Catalog', description: 'Create and edit products, categories, variants, and media' },
      { key: PERMISSIONS.PRODUCTS_APPROVE, label: 'Approve Catalog', description: 'Approve, reject, or archive vendor product submissions' },
      { key: PERMISSIONS.INVENTORY_ADJUST, label: 'Adjust Inventory', description: 'Restock harvest batches and log stock adjustments' },
    ],
  },
  {
    group: 'Sales, Orders & Support',
    items: [
      { key: PERMISSIONS.ORDERS_READ, label: 'Read Orders', description: 'View orders, customer details, and GST invoices' },
      { key: PERMISSIONS.ORDERS_FULFILL, label: 'Fulfill Orders', description: 'Verify manual payments, dispatch AWBs, mark delivered' },
      { key: PERMISSIONS.ORDERS_REFUND, label: 'Issue Refunds', description: 'Process Razorpay/wallet refunds & GST credit notes (step-up)' },
      { key: PERMISSIONS.CLAIMS_RESOLVE, label: 'Resolve Claims', description: 'Review breakage/leakage claims and issue resolutions' },
      { key: PERMISSIONS.SHIPPING_MANAGE, label: 'Manage Shipping', description: 'Manage courier rules, PIN serviceability & export batches' },
    ],
  },
  {
    group: 'Vendors, Finance & Growth',
    items: [
      { key: PERMISSIONS.VENDORS_MANAGE, label: 'Manage Vendors', description: 'Onboard, approve, suspend vendors & configure store settings' },
      { key: PERMISSIONS.PAYOUTS_EXECUTE, label: 'Execute Payouts', description: 'Settle vendor ledger balances & record payout UTRs (step-up)' },
      { key: PERMISSIONS.PROMOTIONS_MANAGE, label: 'Manage Marketing', description: 'Create coupons, seasonal campaigns & moderate reviews' },
      { key: PERMISSIONS.REPORTS_VIEW, label: 'View Reports', description: 'Access revenue analytics, GST packs & CSV exports' },
    ],
  },
  {
    group: 'Access & Compliance',
    items: [
      { key: PERMISSIONS.USERS_MANAGE, label: 'Manage Staff & Access', description: 'Invite staff, edit permissions & revoke sessions (step-up)' },
      { key: PERMISSIONS.AUDIT_READ, label: 'Read Audit Logs', description: 'Inspect immutable privileged activity logs' },
    ],
  },
];

export const ROLE_TEMPLATES: Record<string, { label: string; description: string; permissions: Permission[] }> = {
  super_admin: {
    label: 'Super Admin',
    description: 'Full unrestricted platform, finance, security & access control',
    permissions: Object.values(PERMISSIONS),
  },
  administrator: {
    label: 'Administrator',
    description: 'Platform-wide operations without destructive payout execution',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
      PERMISSIONS.PRODUCTS_APPROVE,
      PERMISSIONS.INVENTORY_ADJUST,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
      PERMISSIONS.CLAIMS_RESOLVE,
      PERMISSIONS.SHIPPING_MANAGE,
      PERMISSIONS.VENDORS_MANAGE,
      PERMISSIONS.PROMOTIONS_MANAGE,
      PERMISSIONS.REPORTS_VIEW,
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
      PERMISSIONS.INVENTORY_ADJUST,
    ],
  },
  catalog_reviewer: {
    label: 'Catalog Reviewer',
    description: 'Moderate and approve/reject vendor product submissions',
    permissions: [PERMISSIONS.PRODUCTS_READ, PERMISSIONS.PRODUCTS_APPROVE],
  },
  order_manager: {
    label: 'Order Manager',
    description: 'Oversee orders, payment confirmation, fulfillment & shipping',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_FULFILL,
      PERMISSIONS.SHIPPING_MANAGE,
      PERMISSIONS.CLAIMS_RESOLVE,
    ],
  },
  fulfillment_staff: {
    label: 'Fulfillment Staff',
    description: 'Pack orders, record courier AWBs, manage inventory batches',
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
    description: 'Assist buyers, review breakage/leakage claims & inspect orders',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.CLAIMS_RESOLVE,
    ],
  },
  finance_manager: {
    label: 'Finance Manager',
    description: 'Refunds, vendor payout execution, GST reports & audit logs',
    permissions: [
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_REFUND,
      PERMISSIONS.PAYOUTS_EXECUTE,
      PERMISSIONS.REPORTS_VIEW,
      PERMISSIONS.AUDIT_READ,
    ],
  },
  marketing_manager: {
    label: 'Marketing Manager',
    description: 'Campaigns, coupons, reviews moderation & analytics',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PROMOTIONS_MANAGE,
      PERMISSIONS.REPORTS_VIEW,
    ],
  },
  // Legacy template aliases kept for backward compatibility with existing invites
  catalog_staff: {
    label: 'Catalog Staff',
    description: 'Catalog editing, approval & promotions',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
      PERMISSIONS.PRODUCTS_APPROVE,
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
    description: 'Refunds, payouts & financial reporting',
    permissions: [
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_REFUND,
      PERMISSIONS.PAYOUTS_EXECUTE,
      PERMISSIONS.REPORTS_VIEW,
    ],
  },
  support: {
    label: 'Support Staff',
    description: 'Orders read & claim resolution',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.CLAIMS_RESOLVE,
    ],
  },
  vendor: {
    label: 'Vendor (Own Data Scoped)',
    description: 'Strictly scoped to own village products, media, orders & statements',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.PRODUCTS_WRITE,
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
