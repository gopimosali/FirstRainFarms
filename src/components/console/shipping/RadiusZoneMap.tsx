'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

import type { DispatchMode } from '@/lib/shipping/domestic-rates';

export interface RadiusMapPoint {
  pincode: string;
  city: string;
  state: string;
  places: string;
  lat: number;
  lng: number;
  distanceKm: number;
  withinPrimaryRadius: boolean;
  isActive: boolean;
  localFreshOk: boolean;
  dispatchMode?: DispatchMode | null;
}

interface RadiusZoneMapProps {
  center: { lat: number; lng: number; label: string };
  radiusKm: number;
  bufferKm: number;
  points: RadiusMapPoint[];
  selectedPins: Set<string>;
  onTogglePin: (pincode: string) => void;
  onPickCenter: (lat: number, lng: number) => void;
}

export function RadiusZoneMap({
  center,
  radiusKm,
  bufferKm,
  points,
  selectedPins,
  onTogglePin,
  onPickCenter,
}: RadiusZoneMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const lastFitKeyRef = useRef<string>('');
  const onToggleRef = useRef(onTogglePin);
  const onPickCenterRef = useRef(onPickCenter);

  useEffect(() => {
    onToggleRef.current = onTogglePin;
  }, [onTogglePin]);

  useEffect(() => {
    onPickCenterRef.current = onPickCenter;
  }, [onPickCenter]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 11,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Math.round(e.latlng.lat * 10000) / 10000;
      const lng = Math.round(e.latlng.lng * 10000) / 10000;
      if (lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98) {
        onPickCenterRef.current(lat, lng);
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      lastFitKeyRef.current = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render circles and PIN markers whenever center, radius, points, or selection changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Outer buffer ring (subtle dashed ochre)
    if (bufferKm > 0) {
      L.circle([center.lat, center.lng], {
        radius: (radiusKm + bufferKm) * 1000,
        color: '#C98A4B',
        weight: 1.5,
        dashArray: '6 6',
        fillColor: '#C98A4B',
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(group);
    }

    // Primary radius circle (Deep Forest Green)
    const primaryCircle = L.circle([center.lat, center.lng], {
      radius: radiusKm * 1000,
      color: '#1E3F32',
      weight: 2,
      fillColor: '#1E3F32',
      fillOpacity: 0.1,
      interactive: false,
    }).addTo(group);

    // Center hub pin
    L.circleMarker([center.lat, center.lng], {
      radius: 8,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#A65A38',
      fillOpacity: 1,
    })
      .bindTooltip(`Center: ${center.label}`, { direction: 'top', offset: [0, -6] })
      .addTo(group);

    // Matching PIN markers
    for (const pt of points) {
      const isSelected = selectedPins.has(pt.pincode);
      const fillColor = isSelected
        ? '#A65A38'
        : pt.isActive
          ? pt.dispatchMode === 'SHIPROCKET'
            ? '#C98A4B'
            : '#1E3F32'
          : pt.withinPrimaryRadius
            ? '#6E8473'
            : '#A8A29E';

      const primaryPlace = pt.places.split(', ')[0] || pt.city;
      const modeLabel = pt.dispatchMode === 'SHIPROCKET' ? 'Shiprocket' : 'Manual (Farmer/Rider)';
      const statusBadge = pt.isActive
        ? `Active · ${modeLabel}${pt.localFreshOk ? ' · Fresh' : ''}`
        : isSelected
          ? 'Selected to enable'
          : 'Not enabled';

      const marker = L.circleMarker([pt.lat, pt.lng], {
        radius: isSelected ? 7 : 5.5,
        color: '#FFFFFF',
        weight: isSelected ? 2 : 1.5,
        fillColor,
        fillOpacity: isSelected ? 0.95 : 0.85,
      });

      marker.bindTooltip(
        `<div style="font-size:12px;line-height:1.35">
          <strong>${pt.pincode}</strong> · ${pt.distanceKm} km<br/>
          <span>${primaryPlace}, ${pt.city}</span><br/>
          <span style="color:#666">${statusBadge}</span>
        </div>`,
        { direction: 'top', offset: [0, -6] },
      );

      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onToggleRef.current(pt.pincode);
      });

      marker.addTo(group);
    }

    // Fit map view cleanly when center or radius changes (don't jump on individual marker clicks)
    const fitKey = `${center.lat.toFixed(4)},${center.lng.toFixed(4)},${radiusKm}`;
    if (lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      const bounds = primaryCircle.getBounds();
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 });
    }
  }, [center, radiusKm, bufferKm, points, selectedPins]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
      <div ref={containerRef} className="z-0 h-[360px] w-full sm:h-[430px]" />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-white px-3.5 py-2 text-[11px] text-stone-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-frf-terracotta" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-frf-forest" />
            Active · Manual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-frf-ochre" />
            Active · Shiprocket
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-stone-400" />
            Nearby (+{bufferKm} km)
          </span>
        </div>
        <span className="text-stone-500">Click map to move center · Click dots to toggle PIN</span>
      </div>
    </div>
  );
}
