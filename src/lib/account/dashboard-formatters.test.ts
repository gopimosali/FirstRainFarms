import { describe, expect, it } from 'vitest';
import {
  formatAccountDate,
  formatDestinationCountry,
  formatOrderItemsSummary,
  getCustomerOrderStatusMeta,
  getUserInitials,
} from './dashboard-formatters';

describe('Customer Dashboard formatters', () => {
  it('formats dates deterministically in UTC without raw ISO strings', () => {
    expect(formatAccountDate('2027-01-02T11:15:00.000Z')).toBe('2 Jan 2027');
    expect(formatAccountDate(new Date('2026-12-18T10:25:00Z'))).toBe('18 Dec 2026');
    expect(formatAccountDate('invalid-date')).toBe('');
  });

  it('maps country codes to human-readable labels', () => {
    expect(formatDestinationCountry('IN')).toBe('India');
    expect(formatDestinationCountry('us')).toBe('United States');
    expect(formatDestinationCountry('GB')).toBe('United Kingdom');
    expect(formatDestinationCountry('JP')).toBe('JP');
  });

  it('derives clean member initials', () => {
    expect(getUserInitials('Ananya Reddy')).toBe('AR');
    expect(getUserInitials('Asha')).toBe('AS');
    expect(getUserInitials('Sri Lakshmi Devi')).toBe('SD');
    expect(getUserInitials('')).toBe('FR');
  });

  it('summarizes order items cleanly for single and multi-item baskets', () => {
    expect(formatOrderItemsSummary([])).toBeNull();
    expect(
      formatOrderItemsSummary([{ title: 'Pure Cultured Cow Ghee', quantity: 1 }]),
    ).toBe('Pure Cultured Cow Ghee');
    expect(
      formatOrderItemsSummary([{ title: 'Sun-Dried Turmeric Powder', quantity: 3 }]),
    ).toBe('Sun-Dried Turmeric Powder × 3');
    expect(
      formatOrderItemsSummary([
        { title: 'Pure Cultured Cow Ghee', quantity: 1 },
        { title: 'Wood-Pressed Groundnut Oil', quantity: 1 },
      ]),
    ).toBe('Pure Cultured Cow Ghee + 1 more item');
    expect(
      formatOrderItemsSummary([
        { title: 'Pure Cultured Cow Ghee', quantity: 1 },
        { title: 'Wood-Pressed Groundnut Oil', quantity: 1 },
        { title: 'Sun-Dried Turmeric Powder', quantity: 2 },
      ]),
    ).toBe('Pure Cultured Cow Ghee + 2 more items');
  });

  it('maps independent payment, fulfillment, and claim statuses into plain-English customer badges', () => {
    expect(
      getCustomerOrderStatusMeta({
        paymentStatus: 'PAID',
        fulfillmentStatus: 'DELIVERED',
      }),
    ).toEqual({
      primaryLabel: 'Delivered',
      primaryTone: 'success',
      secondaryLabel: null,
      secondaryTone: null,
      filterBucket: 'delivered',
    });

    expect(
      getCustomerOrderStatusMeta({
        paymentStatus: 'PAID',
        fulfillmentStatus: 'BATCHED_FOR_EXPORT',
      }),
    ).toEqual({
      primaryLabel: 'Scheduled for Weekly Export',
      primaryTone: 'info',
      secondaryLabel: null,
      secondaryTone: null,
      filterBucket: 'active',
    });

    expect(
      getCustomerOrderStatusMeta({
        paymentStatus: 'EXPIRED',
        fulfillmentStatus: 'UNFULFILLED',
      }),
    ).toEqual({
      primaryLabel: 'Payment Expired',
      primaryTone: 'neutral',
      secondaryLabel: null,
      secondaryTone: null,
      filterBucket: 'closed',
    });

    expect(
      getCustomerOrderStatusMeta({
        paymentStatus: 'PARTIALLY_REFUNDED',
        fulfillmentStatus: 'DELIVERED',
        returnClaimStatus: 'APPROVED_REFUND',
      }),
    ).toEqual({
      primaryLabel: 'Delivered',
      primaryTone: 'success',
      secondaryLabel: 'Partially Refunded',
      secondaryTone: 'info',
      filterBucket: 'delivered',
    });

    expect(
      getCustomerOrderStatusMeta({
        paymentStatus: 'PAID',
        fulfillmentStatus: 'DELIVERED',
        returnClaimStatus: 'UNDER_REVIEW',
      }),
    ).toEqual({
      primaryLabel: 'Delivered',
      primaryTone: 'success',
      secondaryLabel: 'Claim Under Review',
      secondaryTone: 'warning',
      filterBucket: 'delivered',
    });
  });
});
