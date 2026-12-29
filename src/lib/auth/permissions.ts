export const STAFF_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours (S7)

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
    group: 'Products, Photos & Stock',
    items: [
      { key: PERMISSIONS.PRODUCTS_READ, label: 'View Products & Stock', description: 'See products, pack sizes, categories, and harvest stock batches' },
      { key: PERMISSIONS.PRODUCTS_WRITE, label: 'Add & Edit Products', description: 'Create and update products and pack sizes in the Product Editor' },
      { key: PERMISSIONS.PRODUCTS_APPROVE, label: 'Approve & Publish Products', description: 'Approve, reject, hide, or publish vendor product listings' },
      { key: PERMISSIONS.CATEGORIES_MANAGE, label: 'Manage Categories', description: 'Create, edit, and organize store categories' },
      { key: PERMISSIONS.MEDIA_MANAGE, label: 'Manage Photos & Media', description: 'Upload photos, edit photo descriptions, and organize media' },
      { key: PERMISSIONS.INVENTORY_ADJUST, label: 'Update Stock & Batches', description: 'Add fresh harvest stock and adjust batch quantities' },
    ],
  },
  {
    group: 'Orders, Shipping & Customers',
    items: [
      { key: PERMISSIONS.ORDERS_READ, label: 'View Orders & Invoices', description: 'See customer orders, delivery timelines, and GST invoices' },
      { key: PERMISSIONS.ORDERS_FULFILL, label: 'Pack & Ship Orders', description: 'Pack orders, enter courier tracking numbers, and mark delivered' },
      { key: PERMISSIONS.PAYMENTS_VERIFY, label: 'Verify Payments', description: 'View payment records, generate custom UPI QR codes, confirm UPI payments, and cancel unpaid orders' },
      { key: PERMISSIONS.ORDERS_REFUND, label: 'Issue Refunds', description: 'Send refunds and GST credit notes (requires fresh sign-in check)' },
      { key: PERMISSIONS.CLAIMS_RESOLVE, label: 'Resolve Customer Claims', description: 'Review breakage or leakage claims and approve replacements or wallet credit' },
      { key: PERMISSIONS.SHIPPING_MANAGE, label: 'Manage Delivery & Shipping', description: 'Manage courier rules, serviceable PIN codes, and Friday export batches' },
      { key: PERMISSIONS.CUSTOMERS_READ, label: 'View Customers', description: 'See customer list, contact details, addresses, and wallet balances' },
    ],
  },
  {
    group: 'Vendors & Finance',
    items: [
      { key: PERMISSIONS.VENDORS_MANAGE, label: 'Manage Village Producers', description: 'Add, approve, or pause village farmers and producer groups, and set payout terms' },
      { key: PERMISSIONS.PAYOUTS_EXECUTE, label: 'Record Vendor Payouts', description: 'Settle vendor balances and record bank/UPI payouts (requires fresh sign-in check)' },
      { key: PERMISSIONS.REPORTS_VIEW, label: 'View Sales & Tax Reports', description: 'See revenue reports, GST tax summaries, and spreadsheet downloads' },
    ],
  },
  {
    group: 'Coupons & Reviews',
    items: [
      { key: PERMISSIONS.PROMOTIONS_MANAGE, label: 'Manage Coupons & Offers', description: 'Create and pause discount coupons and seasonal offers' },
      { key: PERMISSIONS.REVIEWS_MODERATE, label: 'Moderate Customer Reviews', description: 'Publish or hide customer product ratings and reviews' },
    ],
  },
  {
    group: 'Store Settings & Team Access',
    items: [
      { key: PERMISSIONS.SETTINGS_MANAGE, label: 'Manage Store Settings', description: 'Edit top announcement bar, FRF FSSAI license, UPI payment details, and support contacts' },
      { key: PERMISSIONS.USERS_MANAGE, label: 'Manage Team & Access', description: 'Invite team members, change permissions, and sign out devices (requires fresh sign-in check)' },
      { key: PERMISSIONS.AUDIT_READ, label: 'View Activity Log', description: 'Review the permanent history of important store and team changes' },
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

export const VENDOR_ALLOWED_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.PRODUCTS_READ,
  PERMISSIONS.PRODUCTS_WRITE,
  PERMISSIONS.MEDIA_MANAGE,
  PERMISSIONS.ORDERS_READ,
  PERMISSIONS.ORDERS_FULFILL,
]);

export function validatePermissions(
  input: string[],
  options?: { vendorScoped?: boolean },
): Permission[] {
  const invalid = input.filter((p) => !ALL_PERMISSIONS.has(p));
  if (invalid.length > 0) {
    throw new Error(`Invalid permission keys: ${invalid.join(', ')}`);
  }
  const unique = Array.from(new Set(input)) as Permission[];
  if (options?.vendorScoped) {
    const disallowed = unique.filter((p) => !VENDOR_ALLOWED_PERMISSIONS.has(p));
    if (disallowed.length > 0) {
      throw new Error(
        `Vendor accounts cannot be granted platform-wide permissions: ${disallowed.join(', ')}`,
      );
    }
  }
  return unique;
}
