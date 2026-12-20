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

export const ROLE_TEMPLATES: Record<string, { label: string; permissions: Permission[] }> = {
  super_admin: {
    label: 'Super Admin',
    permissions: Object.values(PERMISSIONS),
  },
  catalog_staff: {
    label: 'Catalog Staff',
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
    permissions: [
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.ORDERS_REFUND,
      PERMISSIONS.PAYOUTS_EXECUTE,
      PERMISSIONS.REPORTS_VIEW,
    ],
  },
  support: {
    label: 'Support Staff',
    permissions: [
      PERMISSIONS.PRODUCTS_READ,
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.CLAIMS_RESOLVE,
    ],
  },
  vendor: {
    label: 'Vendor (Own Data Scoped)',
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
