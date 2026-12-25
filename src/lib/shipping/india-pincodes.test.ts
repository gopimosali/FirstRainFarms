import { describe, expect, it } from 'vitest';
import {
  findPincodesInRadius,
  haversineKm,
  lookupIndiaPincode,
  searchIndiaPincodes,
} from './india-pincodes';

describe('India PIN directory & radius search', () => {
  it('computes accurate Haversine distances', () => {
    // Hyderabad (Madhapur) to Secunderabad ~12-16 km
    const dist = haversineKm(17.4411, 78.3885, 17.4399, 78.4983);
    expect(dist).toBeGreaterThan(10);
    expect(dist).toBeLessThan(14);
    expect(haversineKm(17.44, 78.38, 17.44, 78.38)).toBe(0);
  });

  it('looks up exact Indian PIN codes including Hyderabad and Ambaripet', () => {
    const madhapur = lookupIndiaPincode('500081');
    expect(madhapur).not.toBeNull();
    expect(madhapur?.state).toBe('Telangana');
    expect(madhapur?.places.toLowerCase()).toContain('madhapur');

    const ambaripet = lookupIndiaPincode('505306');
    expect(ambaripet).not.toBeNull();
    expect(ambaripet?.places.toLowerCase()).toContain('ambaripet');

    expect(lookupIndiaPincode('999999')).toBeNull();
    expect(lookupIndiaPincode('abc')).toBeNull();
  });

  it('searches by village/area name and returns relevant PINs', () => {
    const results = searchIndiaPincodes('Ambaripet', 10);
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results.some((r) => r.pincode === '505306')).toBe(true);
  });

  it('finds all PIN codes within a 10 km radius sorted by distance', () => {
    const center = lookupIndiaPincode('500081')!;
    const matches = findPincodesInRadius({
      lat: center.lat,
      lng: center.lng,
      radiusKm: 10,
      bufferKm: 5,
    });

    const primary = matches.filter((m) => m.withinPrimaryRadius);
    expect(primary.length).toBeGreaterThan(5);
    expect(primary[0]?.pincode).toBe('500081');
    expect(primary[0]?.distanceKm).toBe(0);
    for (let i = 1; i < matches.length; i++) {
      expect(matches[i]!.distanceKm).toBeGreaterThanOrEqual(matches[i - 1]!.distanceKm);
    }
  });
});
