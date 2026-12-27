'use client';

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  Plus,
  Search,
  SlidersHorizontal,
  Sprout,
  Trash2,
  Truck,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  selectDistanceSlab,
  type DispatchMode,
  type DomesticOriginSource,
  type DomesticShippingRules,
} from '@/lib/shipping/domestic-rates';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { DistanceSlabsEditor } from './DistanceSlabsEditor';
import type { RadiusMapPoint } from './RadiusZoneMap';

const RadiusZoneMap = dynamic(
  () => import('./RadiusZoneMap').then((mod) => mod.RadiusZoneMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[360px] items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-500 sm:h-[430px]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-frf-terracotta" />
        Loading interactive map...
      </div>
    ),
  },
);

export interface ActivePincodeRow {
  pincode: string;
  city: string;
  state: string;
  localFreshOk: boolean;
  dispatchMode: DispatchMode;
  originPincode: string | null;
  originLat: number | null;
  originLng: number | null;
  effectiveOriginSource: DomesticOriginSource;
  effectiveOriginPincode: string | null;
  effectiveOriginLabel: string | null;
  distanceKm: number | null;
  deliverySlots: string[];
  lat: number | null;
  lng: number | null;
  places: string;
}

export interface VendorHubShortcut {
  id: string;
  name: string;
  village: string;
  pickupPincode: string;
  lat: number | null;
  lng: number | null;
}

interface SuggestionItem {
  pincode: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  places: string;
}

const RADIUS_PRESETS = [5, 10, 15, 25, 50];

export function DeliveryZonesWorkspace({
  initialPincodes,
  vendorHubs,
  initialRules,
}: {
  initialPincodes: ActivePincodeRow[];
  vendorHubs: VendorHubShortcut[];
  initialRules: DomesticShippingRules;
}) {
  const [tab, setTab] = useState<'radius' | 'active' | 'slabs'>('radius');
  const [activePincodes, setActivePincodes] = useState<ActivePincodeRow[]>(initialPincodes);
  const [rules, setRules] = useState<DomesticShippingRules>(initialRules);

  const initialPinCandidate =
    vendorHubs[0]?.pickupPincode ||
    initialRules.default_origin_pincode ||
    initialPincodes[0]?.pincode ||
    '500081';
  const defaultPin = /^\d{6}$/.test(initialPinCandidate) ? initialPinCandidate : '';

  // Radius finder state
  const [searchQuery, setSearchQuery] = useState(defaultPin);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [center, setCenter] = useState<{
    lat: number;
    lng: number;
    pincode: string | null;
    label: string;
  } | null>(null);
  const [matches, setMatches] = useState<RadiusMapPoint[]>([]);
  const [selectedPins, setSelectedPins] = useState<Set<string>>(new Set());
  const [dispatchMode, setDispatchMode] = useState<DispatchMode>('MANUAL');
  const [saveZoneOrigin, setSaveZoneOrigin] = useState(true);
  const [localFreshFlag, setLocalFreshFlag] = useState(true);
  const [showBufferRows, setShowBufferRows] = useState(false);

  const [loadingRadius, setLoadingRadius] = useState(Boolean(defaultPin));
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Active PINs tab state
  const [activeFilter, setActiveFilter] = useState('');
  const [freshFilter, setFreshFilter] = useState<'all' | 'fresh' | 'standard'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'MANUAL' | 'SHIPROCKET'>('all');
  const [selectedActivePins, setSelectedActivePins] = useState<Set<string>>(new Set());
  const [manualPin, setManualPin] = useState('');
  const [manualDispatchMode, setManualDispatchMode] = useState<DispatchMode>('MANUAL');
  const [manualLocalFresh, setManualLocalFresh] = useState(true);

  const searchAbortRef = useRef<AbortController | null>(null);

  // Refresh active PIN list from DB
  const refreshActivePincodes = useCallback(async () => {
    const res = await fetch('/api/admin/shipping/pincodes');
    if (!res.ok) return;
    const data = (await res.json()) as { pincodes: ActivePincodeRow[] };
    setActivePincodes(data.pincodes ?? []);
  }, []);

  // Run radius query by PIN or coordinates
  const runRadiusSearch = useCallback(
    async (
      params:
        | { pincode: string; radiusKm: number }
        | { lat: number; lng: number; radiusKm: number; label?: string },
    ) => {
      setLoadingRadius(true);
      setStatusMessage(null);
      try {
        const qs = new URLSearchParams();
        qs.set('radius_km', String(params.radiusKm));
        qs.set('buffer_km', '5');
        if ('pincode' in params) {
          qs.set('pincode', params.pincode);
        } else {
          qs.set('lat', String(params.lat));
          qs.set('lng', String(params.lng));
          if (params.label) qs.set('label', params.label);
        }

        const res = await fetch(`/api/admin/shipping/radius?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          setStatusMessage({ type: 'error', text: data.error ?? 'Failed to search PIN codes.' });
          return;
        }

        const foundMatches = (data.matches ?? []) as RadiusMapPoint[];
        setCenter(data.center);
        setMatches(foundMatches);
        // Pre-select all PIN codes inside the primary radius
        setSelectedPins(
          new Set(foundMatches.filter((m) => m.withinPrimaryRadius).map((m) => m.pincode)),
        );
      } catch {
        setStatusMessage({ type: 'error', text: 'Network error searching PIN codes.' });
      } finally {
        setLoadingRadius(false);
      }
    },
    [],
  );

  // Auto-load initial radius around first vendor hub or Hyderabad (500081)
  useEffect(() => {
    if (!defaultPin) return;
    const ctrl = new AbortController();
    const qs = new URLSearchParams({
      radius_km: '10',
      buffer_km: '5',
      pincode: defaultPin,
    });

    void fetch(`/api/admin/shipping/radius?${qs.toString()}`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json();
        if (ctrl.signal.aborted) return;
        if (!res.ok) {
          setStatusMessage({ type: 'error', text: data.error ?? 'Failed to search PIN codes.' });
          return;
        }
        const foundMatches = (data.matches ?? []) as RadiusMapPoint[];
        setCenter(data.center);
        setMatches(foundMatches);
        setSelectedPins(
          new Set(foundMatches.filter((m) => m.withinPrimaryRadius).map((m) => m.pincode)),
        );
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setStatusMessage({ type: 'error', text: 'Network error searching PIN codes.' });
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadingRadius(false);
      });

    return () => ctrl.abort();
  }, [defaultPin]);

  // Live autocomplete suggestions when typing in search box
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return;
    }

    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      try {
        const res = await fetch(`/api/admin/shipping/radius?q=${encodeURIComponent(q)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions: SuggestionItem[] };
        setSuggestions(data.suggestions ?? []);
      } catch {
        // Ignore aborted requests
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  function handleRadiusChange(nextRadius: number) {
    const clamped = Math.max(1, Math.min(200, Math.round(nextRadius)));
    setRadiusKm(clamped);
    if (center) {
      if (center.pincode) {
        void runRadiusSearch({ pincode: center.pincode, radiusKm: clamped });
      } else {
        void runRadiusSearch({
          lat: center.lat,
          lng: center.lng,
          radiusKm: clamped,
          label: center.label,
        });
      }
    }
  }

  const visibleSuggestions = searchQuery.trim().length < 2 ? [] : suggestions;

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowSuggestions(false);
    const cleaned = searchQuery.trim();
    if (/^\d{6}$/.test(cleaned)) {
      void runRadiusSearch({ pincode: cleaned, radiusKm });
      return;
    }
    // Support direct "lat, lng" input (e.g. "17.4486, 78.3908")
    const coordMatch = /^(\d{1,2}(?:\.\d+)?)\s*,\s*(\d{1,2}(?:\.\d+)?)$/.exec(cleaned);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98) {
        void runRadiusSearch({ lat, lng, radiusKm });
        return;
      }
      setStatusMessage({
        type: 'error',
        text: 'Coordinates must be within India (lat 6–38, lng 68–98).',
      });
      return;
    }
    if (visibleSuggestions.length > 0) {
      const top = visibleSuggestions[0]!;
      setSearchQuery(top.pincode);
      void runRadiusSearch({ pincode: top.pincode, radiusKm });
    } else {
      setStatusMessage({
        type: 'error',
        text: 'Enter a 6-digit PIN code, "lat, lng" coordinates, or pick a village/city suggestion.',
      });
    }
  }

  function handleSelectSuggestion(item: SuggestionItem) {
    setShowSuggestions(false);
    setSearchQuery(`${item.pincode} · ${item.places.split(', ')[0] || item.city}`);
    void runRadiusSearch({ pincode: item.pincode, radiusKm });
  }

  const handleTogglePin = useCallback((pincode: string) => {
    setSelectedPins((prev) => {
      const next = new Set(prev);
      if (next.has(pincode)) next.delete(pincode);
      else next.add(pincode);
      return next;
    });
  }, []);

  const handlePickMapCenter = useCallback(
    (lat: number, lng: number) => {
      setSearchQuery(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
      void runRadiusSearch({ lat, lng, radiusKm });
    },
    [radiusKm, runRadiusSearch],
  );

  async function handleSaveRadiusSelection() {
    if (selectedPins.size === 0) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const matchMap = new Map(matches.map((m) => [m.pincode, m]));
      const payload = Array.from(selectedPins).map((pin) => {
        const m = matchMap.get(pin);
        return { pincode: pin, city: m?.city, state: m?.state };
      });

      const res = await fetch('/api/admin/shipping/pincodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pincodes: payload,
          local_fresh_ok: localFreshFlag,
          dispatch_mode: dispatchMode,
          ...(saveZoneOrigin && center
            ? {
                save_origin: true,
                origin_pincode: center.pincode ?? null,
                origin_lat: center.lat,
                origin_lng: center.lng,
              }
            : {
                clear_origin: true,
              }),
          source_note: center
            ? `${radiusKm} km ${dispatchMode} radius around ${center.label}${saveZoneOrigin ? '' : ' (auto origin)'}`
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: data.error ?? 'Could not save PIN codes.' });
        return;
      }

      setStatusMessage({
        type: 'success',
        text: `Saved ${data.saved_count} PIN code${data.saved_count === 1 ? '' : 's'} as ${
          dispatchMode === 'SHIPROCKET' ? 'Shiprocket Courier' : 'Manual (Farmer / Local Rider)'
        } (${localFreshFlag ? 'Local Fresh ON' : 'Standard Only'}).`,
      });

      await refreshActivePincodes();
      // Re-sync map markers with newly active state
      setMatches((prev) =>
        prev.map((m) =>
          selectedPins.has(m.pincode)
            ? { ...m, isActive: true, localFreshOk: localFreshFlag, dispatchMode }
            : m,
        ),
      );
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error while saving PIN codes.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAddManualPin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = manualPin.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setStatusMessage({ type: 'error', text: 'Enter a valid 6-digit Indian PIN code.' });
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/shipping/pincodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pincodes: [{ pincode: cleaned }],
          local_fresh_ok: manualLocalFresh,
          dispatch_mode: manualDispatchMode,
          source_note: `Single PIN add (${manualDispatchMode})`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: data.error ?? 'Could not add PIN code.' });
        return;
      }
      setManualPin('');
      setStatusMessage({
        type: 'success',
        text: `Enabled PIN code ${cleaned} (${
          manualDispatchMode === 'SHIPROCKET' ? 'Shiprocket' : 'Manual — Farmer / Rider'
        }).`,
      });
      await refreshActivePincodes();
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkUpdateActive(
    pincodes: string[],
    patch: {
      localFreshOk?: boolean;
      dispatchMode?: DispatchMode;
      origin?: { pincode: string; lat: number; lng: number; label: string };
      clearOrigin?: boolean;
    },
  ) {
    if (pincodes.length === 0) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const rowMap = new Map(activePincodes.map((r) => [r.pincode, r]));
      const res = await fetch('/api/admin/shipping/pincodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pincodes: pincodes.map((pin) => ({
            pincode: pin,
            city: rowMap.get(pin)?.city,
            state: rowMap.get(pin)?.state,
          })),
          ...(patch.localFreshOk !== undefined ? { local_fresh_ok: patch.localFreshOk } : {}),
          ...(patch.dispatchMode !== undefined ? { dispatch_mode: patch.dispatchMode } : {}),
          ...(patch.origin
            ? {
                save_origin: true,
                origin_pincode: patch.origin.pincode,
                origin_lat: patch.origin.lat,
                origin_lng: patch.origin.lng,
              }
            : {}),
          ...(patch.clearOrigin ? { clear_origin: true } : {}),
          source_note: patch.clearOrigin
            ? 'Cleared zone origin (switched to Auto Vendor/Hub origin)'
            : patch.origin
              ? `Set zone origin to ${patch.origin.label} (${patch.origin.pincode})`
              : patch.dispatchMode
                ? `Switched dispatch mode to ${patch.dispatchMode}`
                : patch.localFreshOk
                  ? 'Marked Local Fresh OK'
                  : 'Switched to Standard Delivery',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: data.error ?? 'Failed to update PIN codes.' });
        return;
      }
      setSelectedActivePins(new Set());
      setStatusMessage({
        type: 'success',
        text: `Updated ${data.saved_count} PIN code${data.saved_count === 1 ? '' : 's'}.`,
      });
      await refreshActivePincodes();
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveActive(pincodes: string[]) {
    if (pincodes.length === 0) return;
    if (
      !window.confirm(
        `Disable ${pincodes.length} PIN code${pincodes.length === 1 ? '' : 's'}? Shoppers in ${
          pincodes.length === 1 ? 'this PIN' : 'these PINs'
        } will no longer be able to place orders.`,
      )
    ) {
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/shipping/pincodes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pincodes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: data.error ?? 'Failed to remove PIN codes.' });
        return;
      }
      setSelectedActivePins(new Set());
      setStatusMessage({
        type: 'success',
        text: `Removed ${data.removed_count} PIN code${data.removed_count === 1 ? '' : 's'}.`,
      });
      await refreshActivePincodes();
    } finally {
      setSaving(false);
    }
  }

  const primaryMatches = useMemo(() => matches.filter((m) => m.withinPrimaryRadius), [matches]);
  const bufferMatches = useMemo(() => matches.filter((m) => !m.withinPrimaryRadius), [matches]);

  const primaryVendorHub = useMemo(
    () => vendorHubs.find((h) => h.lat !== null && h.lng !== null) ?? null,
    [vendorHubs],
  );

  const uniqueVendorPinCount = useMemo(
    () => new Set(vendorHubs.map((h) => h.pickupPincode)).size,
    [vendorHubs],
  );

  const legacyFarManualPins = useMemo(
    () =>
      activePincodes.filter(
        (p) =>
          p.dispatchMode === 'MANUAL' &&
          p.effectiveOriginSource === 'DEFAULT_HUB' &&
          p.distanceKm !== null &&
          p.distanceKm > 50,
      ),
    [activePincodes],
  );

  const vendorAutoOriginActiveCount = useMemo(
    () => activePincodes.filter((p) => p.effectiveOriginSource === 'VENDOR').length,
    [activePincodes],
  );

  const stats = useMemo(() => {
    const localFresh = activePincodes.filter((p) => p.localFreshOk).length;
    const manual = activePincodes.filter((p) => p.dispatchMode === 'MANUAL').length;
    const shiprocket = activePincodes.filter((p) => p.dispatchMode === 'SHIPROCKET').length;
    return {
      total: activePincodes.length,
      manual,
      shiprocket,
      localFresh,
    };
  }, [activePincodes]);

  const filteredActive = useMemo(() => {
    const q = activeFilter.trim().toLowerCase();
    return activePincodes.filter((row) => {
      if (freshFilter === 'fresh' && !row.localFreshOk) return false;
      if (freshFilter === 'standard' && row.localFreshOk) return false;
      if (modeFilter !== 'all' && row.dispatchMode !== modeFilter) return false;
      if (!q) return true;
      return (
        row.pincode.includes(q) ||
        row.city.toLowerCase().includes(q) ||
        row.state.toLowerCase().includes(q) ||
        row.places.toLowerCase().includes(q)
      );
    });
  }, [activePincodes, activeFilter, freshFilter, modeFilter]);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Serviceable PINs
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-frf-forest">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Manual (Farmer / Rider)
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-emerald-700">{stats.manual}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Shiprocket (Courier)
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-frf-terracotta">
            {stats.shiprocket}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Local Fresh (1–2d)
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-stone-800">{stats.localFresh}</p>
        </div>
      </div>

      {/* Info banner confirming Vendor Pickup Auto-Origin is active */}
      {legacyFarManualPins.length === 0 && vendorAutoOriginActiveCount > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-3 text-xs text-emerald-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <p>
              <strong>Auto-Origin from Vendor Pickup PIN is ON</strong> (
              {rules.vendor_origin_scope === 'ALL' ? 'All Domestic Zones' : 'Manual Zones Only'}).{' '}
              {vendorAutoOriginActiveCount} PIN code
              {vendorAutoOriginActiveCount === 1 ? '' : 's'} without a pinned zone origin
              automatically measure distance from the product&apos;s village vendor{' '}
              {primaryVendorHub && uniqueVendorPinCount === 1 ? (
                <>
                  (<strong>{primaryVendorHub.village}</strong> ·{' '}
                  <code className="font-mono font-semibold">{primaryVendorHub.pickupPincode}</code>)
                </>
              ) : (
                <>pickup PIN</>
              )}
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTab('slabs')}
            className="inline-flex h-8 shrink-0 items-center rounded-lg border border-emerald-300 bg-white px-3 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            Configure Origin Mode
          </button>
        </div>
      )}

      {/* Warning when Manual PINs lack a saved local origin and fall back to a distant Default Hub */}
      {legacyFarManualPins.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50/90 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">
                {legacyFarManualPins.length} Manual PIN code
                {legacyFarManualPins.length === 1 ? '' : 's'} have no local origin saved yet
              </p>
              <p className="mt-0.5 text-amber-900/80">
                They are currently measuring distance from your Default Hub (
                <code className="font-mono font-semibold">{rules.default_origin_pincode}</code> ·{' '}
                {rules.default_origin_label}), which makes local PINs show ~
                {legacyFarManualPins[0]?.distanceKm} km. Assign a local farm origin or update your
                Default Hub PIN.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {primaryVendorHub && primaryVendorHub.lat !== null && primaryVendorHub.lng !== null && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  handleBulkUpdateActive(
                    legacyFarManualPins.map((p) => p.pincode),
                    {
                      origin: {
                        pincode: primaryVendorHub.pickupPincode,
                        lat: primaryVendorHub.lat!,
                        lng: primaryVendorHub.lng!,
                        label: primaryVendorHub.village,
                      },
                    },
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
              >
                <Sprout className="h-3.5 w-3.5" />
                Set Origin to {primaryVendorHub.village} ({primaryVendorHub.pickupPincode})
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('slabs')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              Change Default Hub PIN
            </button>
          </div>
        </div>
      )}

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-stone-200 bg-white p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setTab('radius')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'radius'
                ? 'bg-frf-forest text-frf-cream'
                : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            PIN Radius Finder (Map)
          </button>
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'active'
                ? 'bg-frf-forest text-frf-cream'
                : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            Active Serviceable PINs ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setTab('slabs')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'slabs'
                ? 'bg-frf-forest text-frf-cream'
                : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Distance Slabs &amp; Rates (km)
          </button>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium ${
              statusMessage.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {statusMessage.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
        )}
      </div>

      {/* TAB 1: RADIUS FINDER */}
      {tab === 'radius' && (
        <div className="space-y-5">
          {/* Controls Panel */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs sm:p-5">
            <form onSubmit={handleSearchSubmit} className="grid gap-4 lg:grid-cols-12">
              <div className="relative lg:col-span-6">
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Center PIN Code, Village, City, or Lat/Lng
                </label>
                <div className="relative flex gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowSuggestions(true);
                      }}
                      placeholder="e.g. 500081, Ambaripet, or 17.4486, 78.3908"
                      className="h-10 w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-frf-forest focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loadingRadius}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-60"
                  >
                    {loadingRadius ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Compass className="h-3.5 w-3.5" />
                    )}
                    Find PINs
                  </button>
                </div>

                {showSuggestions && visibleSuggestions.length > 0 && (
                  <ul className="absolute left-0 right-12 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-lg">
                    {visibleSuggestions.map((item) => (
                      <li key={item.pincode}>
                        <button
                          type="button"
                          onMouseDown={() => handleSelectSuggestion(item)}
                          className="flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-frf-cream/60"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-frf-forest">
                              {item.pincode}
                            </span>{' '}
                            <span className="font-medium text-stone-800">{item.city}</span>
                            <p className="truncate text-[11px] text-stone-500">{item.places}</p>
                          </div>
                          <span className="shrink-0 text-[11px] text-stone-500">{item.state}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="lg:col-span-6">
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Delivery Radius (km)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {RADIUS_PRESETS.map((km) => (
                    <button
                      key={km}
                      type="button"
                      onClick={() => handleRadiusChange(km)}
                      className={`h-10 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                        radiusKm === km
                          ? 'border-frf-forest bg-frf-forest text-frf-cream'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-frf-terracotta hover:bg-frf-cream/60'
                      }`}
                    >
                      {km} km
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5">
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={radiusKm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val >= 1 && val <= 200) {
                          setRadiusKm(val);
                        }
                      }}
                      onBlur={() => handleRadiusChange(radiusKm)}
                      className="h-9 w-14 text-center font-mono text-xs font-semibold text-stone-900 focus:outline-none"
                    />
                    <span className="text-[11px] font-medium text-stone-500">km</span>
                  </div>
                </div>
              </div>
            </form>

            {/* Quick Farm / Vendor Hub Shortcuts */}
            {vendorHubs.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Quick Center on Village Farm:
                </span>
                {vendorHubs.map((hub) => (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => {
                      setSearchQuery(`${hub.pickupPincode} · ${hub.village}`);
                      void runRadiusSearch({ pincode: hub.pickupPincode, radiusKm });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-frf-forest/15 bg-frf-cream/55 px-3 py-1 text-xs font-medium text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-cream"
                  >
                    <Sprout className="h-3 w-3 text-frf-terracotta" />
                    {hub.village} ({hub.pickupPincode})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Map + Results Split */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Interactive Leaflet Map */}
            <div className="lg:col-span-7">
              {center ? (
                <RadiusZoneMap
                  center={center}
                  radiusKm={radiusKm}
                  bufferKm={5}
                  points={matches}
                  selectedPins={selectedPins}
                  onTogglePin={handleTogglePin}
                  onPickCenter={handlePickMapCenter}
                />
              ) : (
                <div className="flex h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-xs text-stone-500 sm:h-[430px]">
                  <MapPin className="mb-2 h-6 w-6 text-frf-terracotta" />
                  Enter a 6-digit PIN code or village name above to visualize your delivery radius.
                </div>
              )}
            </div>

            {/* Matching PINs Checklist & Bulk Save */}
            <div className="flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50/70 px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    PIN Codes within {radiusKm} km ({primaryMatches.length})
                  </h2>
                  {center && (
                    <p className="text-[11px] text-stone-500">Centered on {center.label}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPins(new Set(primaryMatches.map((m) => m.pincode)))
                    }
                    className="rounded border border-stone-200 bg-white px-2 py-1 text-stone-700 hover:bg-stone-100"
                  >
                    All ({primaryMatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPins(
                        new Set(
                          primaryMatches.filter((m) => !m.isActive).map((m) => m.pincode),
                        ),
                      )
                    }
                    className="rounded border border-stone-200 bg-white px-2 py-1 text-stone-700 hover:bg-stone-100"
                  >
                    New Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPins(new Set())}
                    className="rounded border border-stone-200 bg-white px-2 py-1 text-stone-500 hover:bg-stone-100"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Scrollable PIN rows */}
              <div className="max-h-[300px] flex-1 divide-y divide-stone-100 overflow-y-auto">
                {loadingRadius ? (
                  <div className="flex items-center justify-center py-12 text-xs text-stone-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-frf-terracotta" />
                    Calculating distances across 19,238 Indian PINs...
                  </div>
                ) : primaryMatches.length === 0 ? (
                  <div className="p-6 text-center text-xs text-stone-500">
                    No post-office centroids found inside {radiusKm} km. Try expanding the radius
                    (e.g. {Math.min(50, radiusKm + 10)} km) or check the nearby buffer below.
                  </div>
                ) : (
                  primaryMatches.map((m) => {
                    const checked = selectedPins.has(m.pincode);
                    const estRoadKm =
                      Math.round(m.distanceKm * rules.road_distance_factor * 10) / 10;
                    const previewSlab = selectDistanceSlab(
                      dispatchMode === 'SHIPROCKET' ? rules.shiprocket_slabs : rules.manual_slabs,
                      estRoadKm,
                    );
                    return (
                      <label
                        key={m.pincode}
                        className={`flex cursor-pointer items-start gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-frf-cream/40 ${
                          checked ? 'bg-frf-cream/30' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleTogglePin(m.pincode)}
                          className="mt-0.5 h-4 w-4 rounded border-stone-300 text-frf-forest focus:ring-frf-forest"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-stone-900">{m.pincode}</span>
                            <span className="font-medium text-stone-700">{m.city}</span>
                            {m.isActive && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  m.dispatchMode === 'SHIPROCKET'
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {m.dispatchMode === 'SHIPROCKET' ? 'Shiprocket' : 'Manual'}
                                {m.localFreshOk ? ' · Fresh' : ''}
                              </span>
                            )}
                          </div>
                          {m.places && (
                            <p className="mt-0.5 truncate text-[11px] text-stone-500">
                              {m.places}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0 text-right font-mono text-[11px]">
                          <span className="font-semibold text-frf-terracotta">
                            {m.distanceKm} km
                          </span>
                          {previewSlab && (
                            <span className="block text-[10px] font-semibold text-frf-forest">
                              {formatInrFromPaise(previewSlab.fee_paise)}
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}

                {/* Nearby Buffer Section (+5 km) */}
                {bufferMatches.length > 0 && (
                  <div className="border-t border-stone-200 bg-stone-50/70">
                    <button
                      type="button"
                      onClick={() => setShowBufferRows((v) => !v)}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
                    >
                      <span>
                        Just outside ({radiusKm}–{radiusKm + 5} km · {bufferMatches.length} nearby
                        PINs)
                      </span>
                      <span>{showBufferRows ? 'Hide' : 'Show'}</span>
                    </button>
                    {showBufferRows &&
                      bufferMatches.map((m) => {
                        const checked = selectedPins.has(m.pincode);
                        return (
                          <label
                            key={m.pincode}
                            className="flex cursor-pointer items-start gap-3 border-t border-stone-100 bg-white px-4 py-2 text-xs hover:bg-frf-cream/35"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleTogglePin(m.pincode)}
                              className="mt-0.5 h-4 w-4 rounded border-stone-300 text-frf-forest"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-stone-800">
                                  {m.pincode}
                                </span>
                                <span className="text-stone-600">{m.city}</span>
                                {m.isActive && (
                                  <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                                    Active
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-[11px] text-stone-500">{m.places}</p>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-stone-500">
                              {m.distanceKm} km
                            </span>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Save Footer */}
              <div className="space-y-3 border-t border-stone-200 bg-stone-50/80 p-4">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-600">
                    Assign Dispatch Mode
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDispatchMode('MANUAL')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                        dispatchMode === 'MANUAL'
                          ? 'border-frf-forest bg-frf-forest text-frf-cream'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-frf-terracotta'
                      }`}
                    >
                      <Sprout className="h-3.5 w-3.5" />
                      Manual (Farmer / Rider)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDispatchMode('SHIPROCKET')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                        dispatchMode === 'SHIPROCKET'
                          ? 'border-frf-terracotta bg-frf-terracotta text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-frf-terracotta'
                      }`}
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Shiprocket
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={saveZoneOrigin}
                    onChange={(e) => setSaveZoneOrigin(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-frf-forest focus:ring-frf-forest"
                  />
                  <span>
                    <strong className="text-stone-900">
                      Save map center as origin for km distance slabs
                    </strong>
                    <span className="block text-[11px] text-stone-500">
                      Pins these PINs to this exact map point. Leave unchecked to auto-measure from
                      each product&apos;s vendor pickup PIN (when enabled) or Default Hub.
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={localFreshFlag}
                    onChange={(e) => setLocalFreshFlag(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-frf-forest focus:ring-frf-forest"
                  />
                  <span>
                    <strong className="text-stone-900">
                      Allow Local Fresh Produce (1–2 day delivery)
                    </strong>
                    <span className="block text-[11px] text-stone-500">
                      Turn ON for nearby delivery zones where fresh farm produce (like Drumsticks)
                      can be delivered safely. Turn OFF for shelf-stable pantry items only.
                    </span>
                  </span>
                </label>

                <button
                  type="button"
                  disabled={saving || selectedPins.size === 0}
                  onClick={handleSaveRadiusSelection}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Enable {selectedPins.size} PIN{selectedPins.size === 1 ? '' : 's'} as{' '}
                  {dispatchMode === 'SHIPROCKET' ? 'Shiprocket' : 'Manual'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE SERVICEABLE PINS */}
      {tab === 'active' && (
        <div className="space-y-4">
          {/* Toolbar + Quick Add Single PIN */}
          <div className="grid gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-2xs lg:grid-cols-12">
            <div className="flex flex-wrap items-center gap-2 lg:col-span-7">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={activeFilter}
                  onChange={(e) => setActiveFilter(e.target.value)}
                  placeholder="Filter active PINs by code, village, city, or state..."
                  className="h-10 w-full rounded-lg border border-stone-300 pl-9 pr-3 text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
                />
              </div>
              <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs font-semibold">
                {(
                  [
                    ['all', 'All'],
                    ['fresh', 'Local Fresh'],
                    ['standard', 'Standard'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFreshFilter(key)}
                    className={`rounded-md px-2.5 py-1.5 transition-colors ${
                      freshFilter === key
                        ? 'bg-white text-frf-forest shadow-2xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs font-semibold">
                {(
                  [
                    ['all', 'All Modes'],
                    ['MANUAL', 'Manual'],
                    ['SHIPROCKET', 'Shiprocket'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setModeFilter(key)}
                    className={`rounded-md px-2.5 py-1.5 transition-colors ${
                      modeFilter === key
                        ? 'bg-white text-frf-forest shadow-2xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleQuickAddManualPin}
              className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 lg:col-span-5 lg:justify-end lg:border-t-0 lg:pt-0"
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={manualPin}
                onChange={(e) => setManualPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Add 6-digit PIN"
                className="h-10 w-32 rounded-lg border border-stone-300 px-3 font-mono text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
              />
              <select
                aria-label="Dispatch mode"
                value={manualDispatchMode}
                onChange={(e) => setManualDispatchMode(e.target.value as DispatchMode)}
                className="h-10 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 focus:border-frf-forest focus:outline-none"
              >
                <option value="MANUAL">Manual (Farmer/Rider)</option>
                <option value="SHIPROCKET">Shiprocket</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={manualLocalFresh}
                  onChange={(e) => setManualLocalFresh(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-frf-forest"
                />
                Fresh
              </label>
              <button
                type="submit"
                disabled={saving || manualPin.length !== 6}
                className="inline-flex h-10 items-center gap-1 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add PIN
              </button>
            </form>
          </div>

          {/* Bulk action bar when rows selected */}
          {selectedActivePins.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-frf-terracotta/30 bg-frf-cream/60 px-4 py-2.5 text-xs">
              <span className="font-semibold text-frf-forest">
                {selectedActivePins.size} PIN code{selectedActivePins.size === 1 ? '' : 's'}{' '}
                selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleBulkUpdateActive(Array.from(selectedActivePins), {
                      dispatchMode: 'MANUAL',
                    })
                  }
                  className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-50"
                >
                  Set Manual (Farmer/Rider)
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleBulkUpdateActive(Array.from(selectedActivePins), {
                      dispatchMode: 'SHIPROCKET',
                    })
                  }
                  className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-50"
                >
                  Set Shiprocket
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleBulkUpdateActive(Array.from(selectedActivePins), { localFreshOk: true })
                  }
                  className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Local Fresh ON
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleBulkUpdateActive(Array.from(selectedActivePins), { localFreshOk: false })
                  }
                  className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Standard Only
                </button>
                {primaryVendorHub && primaryVendorHub.lat !== null && primaryVendorHub.lng !== null && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      handleBulkUpdateActive(Array.from(selectedActivePins), {
                        origin: {
                          pincode: primaryVendorHub.pickupPincode,
                          lat: primaryVendorHub.lat!,
                          lng: primaryVendorHub.lng!,
                          label: primaryVendorHub.village,
                        },
                      })
                    }
                    className="rounded-lg border border-frf-forest/25 bg-white px-3 py-1.5 font-semibold text-frf-forest hover:bg-frf-cream"
                  >
                    Pin Origin: {primaryVendorHub.village} ({primaryVendorHub.pickupPincode})
                  </button>
                )}
                {Array.from(selectedActivePins).some((pin) => {
                  const row = activePincodes.find((r) => r.pincode === pin);
                  return row?.originLat !== null || row?.originPincode !== null;
                }) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      handleBulkUpdateActive(Array.from(selectedActivePins), {
                        clearOrigin: true,
                      })
                    }
                    className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
                  >
                    Reset to Auto Origin
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleRemoveActive(Array.from(selectedActivePins))}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </div>
          )}

          {/* Active PINs Table */}
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all visible PIN codes"
                        checked={
                          filteredActive.length > 0 &&
                          filteredActive.every((r) => selectedActivePins.has(r.pincode))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedActivePins(new Set(filteredActive.map((r) => r.pincode)));
                          } else {
                            setSelectedActivePins(new Set());
                          }
                        }}
                        className="h-4 w-4 rounded border-stone-300 text-frf-forest"
                      />
                    </th>
                    <th className="px-4 py-3">PIN Code</th>
                    <th className="px-4 py-3">City / District &amp; Areas</th>
                    <th className="px-4 py-3">Dispatch Mode</th>
                    <th className="px-4 py-3">Est. Distance</th>
                    <th className="px-4 py-3">Delivery Tier</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredActive.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-stone-500">
                        {activePincodes.length === 0
                          ? 'No serviceable PIN codes enabled yet. Use the PIN Radius Finder tab to grab PINs around your farm or city.'
                          : 'No active PIN codes match your filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredActive.map((row) => (
                      <tr key={row.pincode} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedActivePins.has(row.pincode)}
                            onChange={() =>
                              setSelectedActivePins((prev) => {
                                const next = new Set(prev);
                                if (next.has(row.pincode)) next.delete(row.pincode);
                                else next.add(row.pincode);
                                return next;
                              })
                            }
                            className="h-4 w-4 rounded border-stone-300 text-frf-forest"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-stone-900">
                          {row.pincode}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-stone-800">
                            {row.city}, <span className="font-normal text-stone-500">{row.state}</span>
                          </p>
                          {row.places && (
                            <p className="max-w-xs truncate text-[11px] text-stone-500">
                              {row.places}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              handleBulkUpdateActive([row.pincode], {
                                dispatchMode:
                                  row.dispatchMode === 'SHIPROCKET' ? 'MANUAL' : 'SHIPROCKET',
                              })
                            }
                            title="Click to switch between Manual (Farmer/Rider) and Shiprocket"
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              row.dispatchMode === 'SHIPROCKET'
                                ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {row.dispatchMode === 'SHIPROCKET' ? (
                              <>
                                <Truck className="h-3 w-3" />
                                Shiprocket
                              </>
                            ) : (
                              <>
                                <Sprout className="h-3 w-3" />
                                Manual (Farmer/Rider)
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-stone-700">
                          {(() => {
                            const slab =
                              row.distanceKm !== null
                                ? selectDistanceSlab(
                                    row.dispatchMode === 'SHIPROCKET'
                                      ? rules.shiprocket_slabs
                                      : rules.manual_slabs,
                                    row.distanceKm,
                                  )
                                : null;
                            return (
                              <>
                                <span>
                                  {row.distanceKm !== null
                                    ? `${
                                        row.effectiveOriginSource === 'VENDOR' &&
                                        uniqueVendorPinCount > 1
                                          ? 'up to '
                                          : ''
                                      }${row.distanceKm} km`
                                    : '—'}
                                  {slab ? ` · ${formatInrFromPaise(slab.fee_paise)}` : ''}
                                </span>
                                {row.effectiveOriginSource === 'ZONE' ? (
                                  <span className="block text-[10px] text-stone-400">
                                    from Zone {row.effectiveOriginPincode ?? 'Origin'}
                                  </span>
                                ) : row.effectiveOriginSource === 'VENDOR' ? (
                                  <span className="block text-[10px] font-medium text-emerald-700">
                                    Auto · Vendor {row.effectiveOriginPincode ?? 'PIN'}
                                    {uniqueVendorPinCount > 1 ? ` (max of ${uniqueVendorPinCount})` : ''}
                                  </span>
                                ) : (
                                  <span
                                    className={`block text-[10px] ${
                                      row.dispatchMode === 'MANUAL' &&
                                      row.distanceKm !== null &&
                                      row.distanceKm > 50
                                        ? 'font-semibold text-amber-700'
                                        : 'text-stone-400'
                                    }`}
                                  >
                                    from Hub {rules.default_origin_pincode}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              handleBulkUpdateActive([row.pincode], {
                                localFreshOk: !row.localFreshOk,
                              })
                            }
                            title="Click to toggle Local Fresh eligibility"
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              row.localFreshOk
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            {row.localFreshOk ? (
                              <>
                                <Sprout className="h-3 w-3" />
                                Local Fresh (1–2d)
                              </>
                            ) : (
                              <>
                                <Truck className="h-3 w-3" />
                                Standard (3–5d)
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleRemoveActive([row.pincode])}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DISTANCE SLABS & RATES (KM) */}
      {tab === 'slabs' && (
        <DistanceSlabsEditor
          initialRules={rules}
          vendorHubs={vendorHubs}
          onSaved={(nextRules) => {
            setRules(nextRules);
            void refreshActivePincodes();
          }}
        />
      )}
    </div>
  );
}
