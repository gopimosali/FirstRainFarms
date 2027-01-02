import {
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
} from 'nuqs/server';
import { z } from 'zod';
import { CUSTOMER_ORDER_FILTER_VALUES } from '@/lib/account/dashboard-formatters';

/**
 * All public and internal URL query parameters across First Rain Farms
 * MUST use strict snake_case (never camelCase or kebab-case).
 */

export const SORT_BY_VALUES = ['featured', 'price_asc', 'price_desc', 'newest'] as const;
export const SHIPPING_TYPE_VALUES = ['pan_india', 'local_fresh', 'intl_export'] as const;
export const PACKAGING_TYPE_VALUES = [
  'GLASS_JAR',
  'PET_EXPORT',
  'TIN',
  'POUCH',
  'BOX',
] as const;

export const catalogQueryParsers = {
  search_query: parseAsString.withDefault(''),
  category_slug: parseAsString,
  min_price: parseAsInteger,
  max_price: parseAsInteger,
  is_trial_size: parseAsBoolean.withDefault(false),
  shipping_type: parseAsStringLiteral(SHIPPING_TYPE_VALUES),
  packaging_type: parseAsStringLiteral(PACKAGING_TYPE_VALUES),
  in_stock_only: parseAsBoolean.withDefault(false),
  sort_by: parseAsStringLiteral(SORT_BY_VALUES).withDefault('featured'),
  page: parseAsInteger.withDefault(1),
};

export const pdpQueryParsers = {
  variant_sku: parseAsString,
  delivery_country: parseAsString.withDefault('IN'),
  delivery_pincode: parseAsString,
};

export const adminOrdersQueryParsers = {
  search_query: parseAsString.withDefault(''),
  payment_status: parseAsString,
  fulfillment_status: parseAsString,
  return_claim_status: parseAsString,
  vendor_id: parseAsString,
  export_batch_id: parseAsString,
  date_from: parseAsString,
  date_to: parseAsString,
  page: parseAsInteger.withDefault(1),
};

export const TRACK_MODE_VALUES = ['order', 'batch'] as const;

export const trackOrderQueryParsers = {
  mode: parseAsStringLiteral(TRACK_MODE_VALUES).withDefault('order'),
  order_number: parseAsString.withDefault(''),
  batch_code: parseAsString.withDefault(''),
};

export const customerAccountQueryParsers = {
  order_status: parseAsStringLiteral(CUSTOMER_ORDER_FILTER_VALUES).withDefault('all'),
};

export const exportBatchNextQuerySchema = z.object({
  destination_country_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Must be ISO-3166 alpha-2 country code'),
});
