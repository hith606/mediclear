import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Reusable interactive Leaflet + OpenStreetMap map component.
 * Renders shipment markers, solid actual custody path, dashed planned From->To route,
 * click-to-pick coordinates, and automatic panning/zooming when GPS updates arrive.
 */
const GeoMap = ({
  markers = [],
  routePoints = [],
  plannedRoute = [],
  focusPoint = null,
  onMapClick = null,
  height = '260px',
  emptyText = 'No GPS coordinates available yet.',
}) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);
  const lastCoordsSigRef = useRef('');
  const lastClickRef = useRef(null);
  const lastFocusKeyRef = useRef(null);

  onMapClickRef.current = onMapClick;

  // Ignore invalid/empty coordinates so unfinished forms stay clean without a map pin.
  const validMarkers = markers.filter(
    (m) => typeof m.lat === 'number' && typeof m.lng === 'number' && !Number.isNaN(m.lat) && !Number.isNaN(m.lng)
  );
  const validRoute = routePoints.filter(
    (pt) => Array.isArray(pt) && typeof pt[0] === 'number' && typeof pt[1] === 'number' && !Number.isNaN(pt[0]) && !Number.isNaN(pt[1])
  );
  const validPlanned = plannedRoute.filter(
    (pt) => Array.isArray(pt) && typeof pt[0] === 'number' && typeof pt[1] === 'number' && !Number.isNaN(pt[0]) && !Number.isNaN(pt[1])
  );

  // Initialize the Leaflet map and OSM tile layer once on mount.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 4,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    map.on('click', (e) => {
      if (onMapClickRef.current) {
        const clicked = {
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        };
        lastClickRef.current = clicked;
        onMapClickRef.current(clicked);
      }
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  const coordsSig = JSON.stringify({
    m: validMarkers.map((m) => [m.lat, m.lng]),
    r: validRoute,
    p: validPlanned,
  });

  // Re-render markers and route polylines cleanly whenever coordinates update.
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const bounds = [];

    if (validPlanned.length >= 2) {
      L.polyline(validPlanned, {
        color: '#94a3b8',
        weight: 2.5,
        opacity: 0.75,
        dashArray: '5, 8',
      }).addTo(layerGroup);
      validPlanned.forEach((pt) => bounds.push(pt));
    }

    if (validRoute.length >= 2) {
      L.polyline(validRoute, {
        color: '#2563eb',
        weight: 3.5,
        opacity: 0.9,
      }).addTo(layerGroup);
      validRoute.forEach((pt) => bounds.push(pt));
    }

    validMarkers.forEach((m) => {
      const color = m.color || '#2563eb';
      const circle = L.circleMarker([m.lat, m.lng], {
        radius: m.radius || 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.95,
      });

      const popupLines = [
        `<div style="font-family:Inter,sans-serif;min-width:150px;">`,
        `<div style="font-weight:700;font-size:12px;color:#0f172a;">${escapeHtml(m.title)}</div>`,
        m.subtitle ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(m.subtitle)}</div>` : '',
        m.meta ? `<div style="font-size:10px;color:#64748b;margin-top:4px;">${escapeHtml(m.meta)}</div>` : '',
        `</div>`,
      ].join('');

      circle.bindPopup(popupLines);
      circle.addTo(layerGroup);
      bounds.push([m.lat, m.lng]);
    });

    if (coordsSig !== lastCoordsSigRef.current) {
      lastCoordsSigRef.current = coordsSig;

      // Preserve the user's current zoom/view if the pin came from clicking on the map itself.
      const clicked = lastClickRef.current;
      const fromMapClick =
        clicked &&
        validMarkers.some(
          (m) => Math.abs(m.lat - clicked.lat) < 1e-5 && Math.abs(m.lng - clicked.lng) < 1e-5
        );
      lastClickRef.current = null;

      if (!fromMapClick) {
        if (bounds.length === 1) {
          map.setView(bounds[0], Math.max(map.getZoom(), 13));
        } else if (bounds.length > 1) {
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
        }
      }
    }
  }, [coordsSig, validMarkers, validRoute, validPlanned]);

  // Fly/center directly onto a newly fetched GPS point or selected autocomplete result.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    const focusKey = focusPoint.key ?? `${focusPoint.lat},${focusPoint.lng}`;
    if (focusKey === lastFocusKeyRef.current) return;
    if (typeof focusPoint.lat === 'number' && typeof focusPoint.lng === 'number' && !Number.isNaN(focusPoint.lat) && !Number.isNaN(focusPoint.lng)) {
      lastFocusKeyRef.current = focusKey;
      map.setView([focusPoint.lat, focusPoint.lng], Math.max(map.getZoom(), 13));
    }
  }, [focusPoint]);

  const hasCoords = validMarkers.length > 0 || validRoute.length > 0 || validPlanned.length > 0;

  return (
    <div
      style={{ height }}
      className={`w-full rounded-xl border border-slate-200 overflow-hidden z-0 relative ${
        onMapClick ? 'cursor-crosshair' : ''
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />
      {!hasCoords && !onMapClick && (
        <div className="absolute inset-0 bg-slate-50/95 flex items-center justify-center text-xs text-slate-400 text-center px-4 z-[400]">
          {emptyText}
        </div>
      )}
    </div>
  );
};

export default GeoMap;
