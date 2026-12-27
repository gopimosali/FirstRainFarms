import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { OriginCandidate } from './domestic-rates';

export interface IndiaPincodeRecord {
  pincode: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  places: string;
}

export interface RadiusPincodeMatch extends IndiaPincodeRecord {
  distanceKm: number;
  withinPrimaryRadius: boolean;
}

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;

let cachedDirectory: {
  all: IndiaPincodeRecord[];
  byPin: Map<string, IndiaPincodeRecord>;
} | null = null;

/**
 * Great-circle Haversine distance in kilometers between two WGS84 coordinates.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Loads the open India Post / GeoNames 19,238-PIN coordinate directory once per server runtime.
 * Server-only: never import from Client Components.
 */
export function getIndiaPincodeDirectory(): {
  all: IndiaPincodeRecord[];
  byPin: Map<string, IndiaPincodeRecord>;
} {
  if (cachedDirectory) return cachedDirectory;

  const gzPath = path.join(process.cwd(), 'src/lib/shipping/data/india-pincodes.tsv.gz');
  const compressed = fs.readFileSync(gzPath);
  const text = zlib.gunzipSync(compressed).toString('utf8');

  const all: IndiaPincodeRecord[] = [];
  const byPin = new Map<string, IndiaPincodeRecord>();

  for (const line of text.split('\n')) {
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 5) continue;
    const pincode = parts[0]!;
    const city = parts[1]!;
    const state = parts[2]!;
    const lat = Number(parts[3]);
    const lng = Number(parts[4]);
    const places = parts[5] ?? '';
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const rec: IndiaPincodeRecord = { pincode, city, state, lat, lng, places };
    all.push(rec);
    byPin.set(pincode, rec);
  }

  cachedDirectory = { all, byPin };
  return cachedDirectory;
}

export function lookupIndiaPincode(pincode: string): IndiaPincodeRecord | null {
  const cleaned = pincode.trim();
  if (!/^\d{6}$/.test(cleaned)) return null;
  return getIndiaPincodeDirectory().byPin.get(cleaned) ?? null;
}

/**
 * Searches Indian PIN codes by 6-digit prefix, village/area name, city/district, or state.
 */
export function searchIndiaPincodes(query: string, limit = 12): IndiaPincodeRecord[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const { all, byPin } = getIndiaPincodeDirectory();

  if (/^\d{6}$/.test(q)) {
    const exact = byPin.get(q);
    return exact ? [exact] : [];
  }

  const scored: Array<{ rec: IndiaPincodeRecord; score: number }> = [];
  const isDigits = /^\d+$/.test(q);

  for (const rec of all) {
    if (isDigits) {
      if (rec.pincode.startsWith(q)) {
        scored.push({ rec, score: 1 });
      }
      continue;
    }

    const placesLower = rec.places.toLowerCase();
    const cityLower = rec.city.toLowerCase();
    const stateLower = rec.state.toLowerCase();

    if (cityLower === q || placesLower.split(', ').some((p) => p === q)) {
      scored.push({ rec, score: 0 });
    } else if (placesLower.startsWith(q) || cityLower.startsWith(q)) {
      scored.push({ rec, score: 1 });
    } else if (placesLower.includes(q)) {
      scored.push({ rec, score: 2 });
    } else if (cityLower.includes(q)) {
      scored.push({ rec, score: 3 });
    } else if (stateLower.includes(q)) {
      scored.push({ rec, score: 4 });
    }
  }

  scored.sort((a, b) => a.score - b.score || a.rec.pincode.localeCompare(b.rec.pincode));
  return scored.slice(0, Math.min(limit, 50)).map((s) => s.rec);
}

/**
 * Finds all Indian PIN codes within `radiusKm` of `(lat, lng)`, plus an optional outer buffer
 * (`bufferKm`, e.g. +5 km) so rural villages near post-office boundaries are easy to spot.
 */
export function findPincodesInRadius(input: {
  lat: number;
  lng: number;
  radiusKm: number;
  bufferKm?: number;
  limit?: number;
}): RadiusPincodeMatch[] {
  const radiusKm = Math.max(1, Math.min(200, input.radiusKm));
  const bufferKm = Math.max(0, Math.min(25, input.bufferKm ?? 5));
  const maxKm = radiusKm + bufferKm;
  const limit = Math.max(10, Math.min(500, input.limit ?? 250));

  // Fast bounding-box prefilter before exact Haversine
  const latDelta = maxKm / 110.574;
  const cosLat = Math.max(0.15, Math.cos(input.lat * DEG_TO_RAD));
  const lngDelta = maxKm / (111.32 * cosLat);

  const minLat = input.lat - latDelta;
  const maxLat = input.lat + latDelta;
  const minLng = input.lng - lngDelta;
  const maxLng = input.lng + lngDelta;

  const { all } = getIndiaPincodeDirectory();
  const matches: RadiusPincodeMatch[] = [];

  for (const rec of all) {
    if (rec.lat < minLat || rec.lat > maxLat || rec.lng < minLng || rec.lng > maxLng) {
      continue;
    }
    const distanceKm = haversineKm(input.lat, input.lng, rec.lat, rec.lng);
    if (distanceKm <= maxKm) {
      matches.push({
        ...rec,
        distanceKm: Math.round(distanceKm * 10) / 10,
        withinPrimaryRadius: distanceKm <= radiusKm,
      });
    }
  }

  matches.sort((a, b) => a.distanceKm - b.distanceKm || a.pincode.localeCompare(b.pincode));
  return matches.slice(0, limit);
}

/**
 * Resolves explicit saved per-zone origin coordinates on `serviceable_pincodes`.
 */
export function resolveZoneOriginCandidate(row: {
  originPincode?: string | null;
  originLat?: number | null;
  originLng?: number | null;
}): OriginCandidate | null {
  if (row.originLat != null && row.originLng != null) {
    return {
      lat: row.originLat,
      lng: row.originLng,
      pincode: row.originPincode ?? null,
      label: row.originPincode ? `Zone ${row.originPincode}` : 'Saved Zone Origin',
    };
  }
  if (row.originPincode) {
    const geo = lookupIndiaPincode(row.originPincode);
    if (geo) {
      return {
        lat: geo.lat,
        lng: geo.lng,
        pincode: geo.pincode,
        label: geo.city,
      };
    }
  }
  return null;
}

/**
 * Resolves valid vendor `pickupPincode` entries into `OriginCandidate`s using the
 * bundled India PIN directory. Unrecognized or missing vendor PINs are skipped safely.
 */
export function buildVendorOriginCandidates(
  vendors: Array<{
    pickupPincode: string | null | undefined;
    village?: string | null;
    businessName?: string | null;
  }>,
): OriginCandidate[] {
  const results: OriginCandidate[] = [];
  for (const v of vendors) {
    if (!v.pickupPincode) continue;
    const geo = lookupIndiaPincode(v.pickupPincode);
    if (!geo) continue;
    results.push({
      lat: geo.lat,
      lng: geo.lng,
      pincode: geo.pincode,
      label: v.village?.trim() || v.businessName?.trim() || geo.city,
    });
  }
  return results;
}
