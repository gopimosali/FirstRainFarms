'use client';

import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Sprout,
  Trash2,
  Truck,
} from 'lucide-react';
import { useState } from 'react';
import {
  DEFAULT_DOMESTIC_SHIPPING_RULES,
  type DistanceSlab,
  type DomesticShippingRules,
  type VendorOriginScope,
} from '@/lib/shipping/domestic-rates';

interface EditableSlabRow {
  id: string;
  label: string;
  minKm: string;
  maxKm: string;
  feeRupees: string;
  freeAboveRupees: string;
}

function toEditableRows(slabs: DistanceSlab[]): EditableSlabRow[] {
  return slabs.map((s) => ({
    id: s.id,
    label: s.label,
    minKm: String(s.min_km),
    maxKm: s.max_km === null ? '' : String(s.max_km),
    feeRupees: (s.fee_paise / 100).toFixed(s.fee_paise % 100 === 0 ? 0 : 2),
    freeAboveRupees:
      s.free_above_paise === null
        ? ''
        : (s.free_above_paise / 100).toFixed(s.free_above_paise % 100 === 0 ? 0 : 2),
  }));
}

function parseEditableRows(
  rows: EditableSlabRow[],
  modeLabel: string,
): { ok: true; slabs: DistanceSlab[] } | { ok: false; error: string } {
  if (rows.length === 0) {
    return { ok: false, error: `Add at least one ${modeLabel} distance slab.` };
  }

  const parsed: DistanceSlab[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    const minKm = Number(r.minKm);
    const maxKm = r.maxKm.trim() === '' ? null : Number(r.maxKm);
    const feeRupees = Number(r.feeRupees);
    const freeAboveRupees =
      r.freeAboveRupees.trim() === '' ? null : Number(r.freeAboveRupees);

    if (!r.label.trim()) {
      return { ok: false, error: `${modeLabel} row ${i + 1}: enter a slab label.` };
    }
    if (!Number.isFinite(minKm) || minKm < 0) {
      return { ok: false, error: `${modeLabel} row ${i + 1}: Min km must be 0 or greater.` };
    }
    if (maxKm !== null && (!Number.isFinite(maxKm) || maxKm <= minKm)) {
      return {
        ok: false,
        error: `${modeLabel} row ${i + 1}: Max km must be greater than Min km (or leave blank for +).`,
      };
    }
    if (!Number.isFinite(feeRupees) || feeRupees < 0) {
      return { ok: false, error: `${modeLabel} row ${i + 1}: Fee (₹) must be 0 or greater.` };
    }
    if (freeAboveRupees !== null && (!Number.isFinite(freeAboveRupees) || freeAboveRupees < 1)) {
      return {
        ok: false,
        error: `${modeLabel} row ${i + 1}: Free-above threshold must be at least ₹1 (or leave blank).`,
      };
    }

    parsed.push({
      id: r.id || `slab-${Date.now()}-${i}`,
      label: r.label.trim(),
      min_km: Math.round(minKm * 10) / 10,
      max_km: maxKm === null ? null : Math.round(maxKm * 10) / 10,
      fee_paise: Math.round(feeRupees * 100),
      free_above_paise: freeAboveRupees === null ? null : Math.round(freeAboveRupees * 100),
    });
  }

  return { ok: true, slabs: parsed };
}

interface DistanceSlabsEditorProps {
  initialRules: DomesticShippingRules;
  vendorHubs?: Array<{
    id: string;
    name: string;
    village: string;
    pickupPincode: string;
  }>;
  onSaved: (nextRules: DomesticShippingRules) => void;
}

export function DistanceSlabsEditor({
  initialRules,
  vendorHubs = [],
  onSaved,
}: DistanceSlabsEditorProps) {
  const [originPin, setOriginPin] = useState(initialRules.default_origin_pincode);
  const [originLabel, setOriginLabel] = useState(initialRules.default_origin_label);
  const [originLat, setOriginLat] = useState(String(initialRules.default_origin_lat));
  const [originLng, setOriginLng] = useState(String(initialRules.default_origin_lng));
  const [roadFactor, setRoadFactor] = useState(String(initialRules.road_distance_factor));
  const [vendorOriginScope, setVendorOriginScope] = useState<VendorOriginScope>(
    initialRules.vendor_origin_scope ?? 'MANUAL_ONLY',
  );
  const [manualRows, setManualRows] = useState<EditableSlabRow[]>(() =>
    toEditableRows(initialRules.manual_slabs),
  );
  const [shiprocketRows, setShiprocketRows] = useState<EditableSlabRow[]>(() =>
    toEditableRows(initialRules.shiprocket_slabs),
  );

  const [lookingUpPin, setLookingUpPin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function handleLookupHubPin() {
    const cleaned = originPin.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setMessage({ type: 'error', text: 'Enter a 6-digit Indian PIN code to look up coordinates.' });
      return;
    }
    setLookingUpPin(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/shipping/radius?pincode=${cleaned}&radius_km=1&buffer_km=0`);
      const data = await res.json();
      if (!res.ok || !data.center) {
        setMessage({ type: 'error', text: data.error ?? 'PIN code not found in directory.' });
        return;
      }
      setOriginLat(String(Number(data.center.lat).toFixed(4)));
      setOriginLng(String(Number(data.center.lng).toFixed(4)));
      if (data.center.label) {
        setOriginLabel(String(data.center.label));
      }
      setMessage({ type: 'success', text: `Loaded coordinates for PIN ${cleaned}.` });
    } catch {
      setMessage({ type: 'error', text: 'Could not look up PIN coordinates right now.' });
    } finally {
      setLookingUpPin(false);
    }
  }

  function updateRow(
    mode: 'MANUAL' | 'SHIPROCKET',
    index: number,
    patch: Partial<EditableSlabRow>,
  ) {
    const setter = mode === 'MANUAL' ? setManualRows : setShiprocketRows;
    setter((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  }

  function addRow(mode: 'MANUAL' | 'SHIPROCKET') {
    const setter = mode === 'MANUAL' ? setManualRows : setShiprocketRows;
    setter((prev) => {
      const last = prev[prev.length - 1];
      const nextMin = last?.maxKm ? last.maxKm : last ? String(Number(last.minKm || 0) + 15) : '0';
      return [
        ...prev,
        {
          id: `${mode.toLowerCase()}-${Date.now()}`,
          label: `${mode === 'MANUAL' ? 'Local' : 'Courier'} (${nextMin}+ km)`,
          minKm: nextMin,
          maxKm: '',
          feeRupees: mode === 'MANUAL' ? '79' : '99',
          freeAboveRupees: '999',
        },
      ];
    });
  }

  function removeRow(mode: 'MANUAL' | 'SHIPROCKET', index: number) {
    const setter = mode === 'MANUAL' ? setManualRows : setShiprocketRows;
    setter((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleResetDefaults() {
    setOriginPin(DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_pincode);
    setOriginLabel(DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_label);
    setOriginLat(String(DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_lat));
    setOriginLng(String(DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_lng));
    setRoadFactor(String(DEFAULT_DOMESTIC_SHIPPING_RULES.road_distance_factor));
    setVendorOriginScope(DEFAULT_DOMESTIC_SHIPPING_RULES.vendor_origin_scope);
    setManualRows(toEditableRows(DEFAULT_DOMESTIC_SHIPPING_RULES.manual_slabs));
    setShiprocketRows(toEditableRows(DEFAULT_DOMESTIC_SHIPPING_RULES.shiprocket_slabs));
    setMessage({
      type: 'success',
      text: 'Loaded recommended defaults. Click Save Distance Slabs to publish.',
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    const lat = Number(originLat);
    const lng = Number(originLng);
    const factor = Number(roadFactor);

    if (!/^\d{6}$/.test(originPin.trim())) {
      setMessage({ type: 'error', text: 'Default Hub PIN must be a valid 6-digit code.' });
      return;
    }
    if (!Number.isFinite(lat) || lat < 6 || lat > 38 || !Number.isFinite(lng) || lng < 68 || lng > 98) {
      setMessage({ type: 'error', text: 'Origin lat/lng must be valid coordinates inside India.' });
      return;
    }
    if (!Number.isFinite(factor) || factor < 1 || factor > 2) {
      setMessage({ type: 'error', text: 'Road distance multiplier must be between 1.0 and 2.0.' });
      return;
    }

    const manualParsed = parseEditableRows(manualRows, 'Manual Delivery');
    if (!manualParsed.ok) {
      setMessage({ type: 'error', text: manualParsed.error });
      return;
    }

    const shiprocketParsed = parseEditableRows(shiprocketRows, 'Shiprocket Courier');
    if (!shiprocketParsed.ok) {
      setMessage({ type: 'error', text: shiprocketParsed.error });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/shipping/rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          default_origin_pincode: originPin.trim(),
          default_origin_label: originLabel.trim() || `Hub ${originPin.trim()}`,
          default_origin_lat: lat,
          default_origin_lng: lng,
          road_distance_factor: factor,
          vendor_origin_scope: vendorOriginScope,
          manual_slabs: manualParsed.slabs,
          shiprocket_slabs: shiprocketParsed.slabs,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMessage({ type: 'error', text: data.error ?? 'Could not save distance slabs.' });
        return;
      }

      const saved = data.rules as DomesticShippingRules;
      setVendorOriginScope(saved.vendor_origin_scope);
      setManualRows(toEditableRows(saved.manual_slabs));
      setShiprocketRows(toEditableRows(saved.shiprocket_slabs));
      setMessage({
        type: 'success',
        text: 'Distance slabs saved and published live across quote & checkout!',
      });
      onSaved(saved);
    } catch {
      setMessage({ type: 'error', text: 'Network error saving distance slabs.' });
    } finally {
      setSaving(false);
    }
  }

  function renderSlabTable(
    mode: 'MANUAL' | 'SHIPROCKET',
    title: string,
    subtitle: string,
    rows: EditableSlabRow[],
  ) {
    const isManual = mode === 'MANUAL';
    return (
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 bg-stone-50/75 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 font-heading text-base font-bold text-frf-forest">
              {isManual ? (
                <Sprout className="h-4 w-4 text-emerald-700" />
              ) : (
                <Truck className="h-4 w-4 text-frf-terracotta" />
              )}
              {title}
            </h3>
            <p className="mt-0.5 text-xs text-stone-600">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => addRow(mode)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
          >
            <Plus className="h-3.5 w-3.5" />
            Add km Slab
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              <tr>
                <th className="px-4 py-2.5">Slab Label</th>
                <th className="w-28 px-3 py-2.5">Min (km)</th>
                <th className="w-32 px-3 py-2.5">Max (km)</th>
                <th className="w-28 px-3 py-2.5">Fee (₹)</th>
                <th className="w-36 px-3 py-2.5">Free Above (₹)</th>
                <th className="w-12 px-3 py-2.5 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((row, idx) => (
                <tr key={row.id} className="hover:bg-stone-50/60">
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={row.label}
                      onChange={(e) => updateRow(mode, idx, { label: e.target.value })}
                      placeholder="e.g. Local Delivery (5–15 km)"
                      className="h-9 w-full min-w-[180px] rounded-lg border border-stone-300 px-2.5 text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      required
                      value={row.minKm}
                      onChange={(e) => updateRow(mode, idx, { minKm: e.target.value })}
                      className="h-9 w-full rounded-lg border border-stone-300 px-2.5 font-mono text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="number"
                      min={0.5}
                      step="0.5"
                      value={row.maxKm}
                      onChange={(e) => updateRow(mode, idx, { maxKm: e.target.value })}
                      placeholder="No limit (+)"
                      className="h-9 w-full rounded-lg border border-stone-300 px-2.5 font-mono text-xs text-stone-900 placeholder:text-stone-400 focus:border-frf-forest focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="number"
                      min={0}
                      step="1"
                      required
                      value={row.feeRupees}
                      onChange={(e) => updateRow(mode, idx, { feeRupees: e.target.value })}
                      className="h-9 w-full rounded-lg border border-stone-300 px-2.5 font-mono text-xs font-semibold text-stone-900 focus:border-frf-forest focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={row.freeAboveRupees}
                      onChange={(e) => updateRow(mode, idx, { freeAboveRupees: e.target.value })}
                      placeholder="Never free"
                      className="h-9 w-full rounded-lg border border-stone-300 px-2.5 font-mono text-xs text-stone-900 placeholder:text-stone-400 focus:border-frf-forest focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      onClick={() => removeRow(mode, idx)}
                      title="Remove slab"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {message && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            message.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Default Origin Hub & Road Distance Factor */}
      <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-2xs">
        <h3 className="flex items-center gap-2 font-heading text-base font-bold text-frf-forest">
          <MapPin className="h-4 w-4 text-frf-terracotta" />
          Default Origin Hub &amp; Distance Calculation (km)
        </h3>
        <p className="mt-1 text-xs text-stone-600">
          Used whenever a serviceable PIN does not have its own map-saved origin point. Unlisted PIN
          codes remain blocked at checkout.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Default Hub PIN *
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={originPin}
                onChange={(e) => setOriginPin(e.target.value.replace(/\D/g, ''))}
                className="h-10 w-full rounded-lg border border-stone-300 px-3 font-mono text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
              />
              <button
                type="button"
                disabled={lookingUpPin}
                onClick={handleLookupHubPin}
                title="Auto-fill lat/lng from PIN"
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-[11px] font-semibold text-stone-700 hover:bg-frf-cream"
              >
                {lookingUpPin ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Compass className="h-3.5 w-3.5" />
                )}
                Fill
              </button>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-stone-700">Hub Label *</label>
            <input
              type="text"
              required
              value={originLabel}
              onChange={(e) => setOriginLabel(e.target.value)}
              placeholder="e.g. Hyderabad Farm Hub"
              className="h-10 w-full rounded-lg border border-stone-300 px-3 text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Latitude *</label>
            <input
              type="number"
              step="0.0001"
              required
              value={originLat}
              onChange={(e) => setOriginLat(e.target.value)}
              className="h-10 w-full rounded-lg border border-stone-300 px-3 font-mono text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Longitude *</label>
            <input
              type="number"
              step="0.0001"
              required
              value={originLng}
              onChange={(e) => setOriginLng(e.target.value)}
              className="h-10 w-full rounded-lg border border-stone-300 px-3 font-mono text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3.5">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-stone-700">Road Factor:</label>
            <input
              type="number"
              min={1}
              max={2}
              step="0.05"
              value={roadFactor}
              onChange={(e) => setRoadFactor(e.target.value)}
              className="h-9 w-20 rounded-lg border border-stone-300 px-2.5 font-mono text-xs text-stone-900 focus:border-frf-forest focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['1', '1.0× Straight-line'],
                ['1.25', '1.25× Standard Road'],
                ['1.35', '1.35× Rural Road'],
              ] as const
            ).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                onClick={() => setRoadFactor(val)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  Number(roadFactor) === Number(val)
                    ? 'border-frf-forest bg-frf-forest text-frf-cream'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:border-frf-terracotta'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Auto-Origin from Vendor pickupPincode */}
        <div className="mt-4 border-t border-stone-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-frf-forest">
                <Sprout className="h-3.5 w-3.5 text-emerald-700" />
                Auto-Origin from Vendor&apos;s Pickup PIN
              </h4>
              <p className="mt-0.5 text-[11px] text-stone-600">
                When a serviceable PIN does not have a pinned map-zone origin, automatically measure
                distance from the product&apos;s village vendor{' '}
                <code className="font-mono">pickupPincode</code> (falls back to Default Hub if
                unavailable; multi-vendor carts use the farthest vendor).
              </p>
            </div>
            {vendorHubs.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                <Sprout className="h-3 w-3" />
                Active:{' '}
                {vendorHubs
                  .slice(0, 3)
                  .map((h) => `${h.village} (${h.pickupPincode})`)
                  .join(', ')}
                {vendorHubs.length > 3 ? ` +${vendorHubs.length - 3}` : ''}
              </span>
            )}
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {(
              [
                {
                  value: 'MANUAL_ONLY' as const,
                  title: 'Manual Zones Only (Recommended)',
                  desc: 'Farmer / Local Rider PINs auto-measure from the vendor’s pickup PIN; Shiprocket PINs use the Default Hub.',
                },
                {
                  value: 'ALL' as const,
                  title: 'All Domestic Zones',
                  desc: 'Both Manual and Shiprocket PINs without a saved zone origin auto-measure from the vendor’s pickup PIN.',
                },
                {
                  value: 'OFF' as const,
                  title: 'Off (Hub / Zone Only)',
                  desc: 'Ignore vendor pickup PINs and always measure from the saved zone origin or Default Hub.',
                },
              ] as const
            ).map((opt) => {
              const active = vendorOriginScope === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setVendorOriginScope(opt.value)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-frf-forest bg-frf-cream/55 ring-1 ring-frf-forest/20'
                      : 'border-stone-200 bg-stone-50/60 hover:border-frf-terracotta/60 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-frf-forest">{opt.title}</span>
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                        active
                          ? 'border-frf-forest bg-frf-forest'
                          : 'border-stone-300 bg-white'
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-stone-600">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Manual Delivery Distance Slabs */}
      {renderSlabTable(
        'MANUAL',
        'Manual Delivery Slabs — Farmer / Friends / Local Rider (km)',
        'Applied to PIN codes assigned to Manual delivery. Leave Max (km) blank on your last row for an open-ended slab.',
        manualRows,
      )}

      {/* Shiprocket Distance Slabs */}
      {renderSlabTable(
        'SHIPROCKET',
        'Shiprocket Courier Slabs (km)',
        'Applied to PIN codes assigned to Shiprocket courier dispatch.',
        shiprocketRows,
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-5 py-4">
        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Recommended Defaults
        </button>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? 'Saving…' : 'Save Distance Slabs'}
        </button>
      </div>
    </form>
  );
}
