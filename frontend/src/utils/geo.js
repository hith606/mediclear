/**
 * Shared browser geolocation & free OpenStreetMap (Nominatim + Photon) helpers.
 * Used across Supply Chain Tracking and Consumer Portal without requiring paid API keys.
 */
// Wraps navigator.geolocation.getCurrentPosition in a Promise for async/await calls.
const tryGetPosition = (options) =>
  new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });

// Converts low-level browser Geolocation error codes into actionable user messages.
export const formatGeoError = (err) => {
  if (!err) return 'Unable to read browser GPS.';
  if (err.code === 1) {
    return 'Location permission is blocked in your browser. Click the icon to the left of the address bar -> set Location to Allow -> reload the page.';
  }
  if (err.code === 2) {
    return 'Device location unavailable. On Windows, enable Settings -> Privacy & security -> Location, use DevTools Sensors, or click directly on the map.';
  }
  if (err.code === 3) {
    return 'Location lookup timed out. Ensure Wi-Fi/Location services are on, or click directly on the map.';
  }
  return err.message || 'Unable to read browser GPS.';
};

// Reads current device coordinates, falling back to Wi-Fi/network accuracy if strict GPS fails.
export const getBrowserCoordinatesDetailed = async ({ timeout = 8000, maximumAge = 30000 } = {}) => {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      coords: null,
      errorMessage: 'Browser blocks GPS on insecure origins. Open the app at http://localhost instead of a network IP.',
    };
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { coords: null, errorMessage: 'Geolocation is not supported in this browser.' };
  }

  try {
    const pos = await tryGetPosition({ enableHighAccuracy: true, timeout, maximumAge });
    return {
      coords: {
        latitude: Number(pos.coords.latitude.toFixed(6)),
        longitude: Number(pos.coords.longitude.toFixed(6)),
      },
      errorMessage: null,
    };
  } catch (err) {
    // Retry once with standard (Wi-Fi/network) accuracy when high-accuracy times out or is unavailable
    if (err?.code === 2 || err?.code === 3) {
      try {
        const pos = await tryGetPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge });
        return {
          coords: {
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
          },
          errorMessage: null,
        };
      } catch (fallbackErr) {
        return { coords: null, errorMessage: formatGeoError(fallbackErr) };
      }
    }
    return { coords: null, errorMessage: formatGeoError(err) };
  }
};

// Lightweight wrapper returning only { latitude, longitude } or null when silent fallback is preferred.
export const getBrowserCoordinates = async (options = {}) => {
  const { coords } = await getBrowserCoordinatesDetailed(options);
  return coords;
};

// In-memory cache of location search queries to avoid redundant Nominatim/Photon API calls.
const geocodeCache = new Map();

// Builds a concise 2-3 segment address label (landmark/street, city, state) from Nominatim metadata.
const formatNominatimLabel = (data, fallback = '') => {
  const addr = data?.address || {};
  const parts = [
    addr.amenity || addr.building || addr.shop || addr.suburb || addr.neighbourhood || addr.road,
    addr.city || addr.town || addr.village || addr.state_district || addr.county,
    addr.state,
    addr.country,
  ].filter(Boolean);
  const unique = [...new Set(parts)];
  if (unique.length >= 2) return unique.slice(0, 3).join(', ');
  if (data?.display_name) return data.display_name.split(',').slice(0, 3).join(',').trim();
  return fallback;
};

// Converts clicked or GPS lat/lng coordinates into a readable place name via OpenStreetMap Nominatim.
export const reverseGeocode = async (lat, lng) => {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) throw new Error('Reverse geocode failed');
    const data = await res.json();
    const label = formatNominatimLabel(data, '');
    if (label) return label;
  } catch {
    // Fallback cleanly when offline or rate-limited
  }
  return `GPS (${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)})`;
};

// Free OpenStreetMap-based fuzzy search (Photon) biased around India for hospital/pharmacy names.
const searchPhoton = async (query) => {
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=20.5937&lon=78.9629&limit=5`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data?.features)) return [];
    return data.features
      .map((f) => {
        const coords = f?.geometry?.coordinates;
        const props = f?.properties || {};
        if (!Array.isArray(coords) || coords.length < 2) return null;
        const lng = Number(parseFloat(coords[0]).toFixed(6));
        const lat = Number(parseFloat(coords[1]).toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const parts = [
          props.name,
          props.city || props.district || props.county,
          props.state,
          props.country,
        ].filter(Boolean);
        const displayName = [...new Set(parts)].slice(0, 3).join(', ') || query;
        return {
          lat,
          lng,
          displayName,
          subtitle: props.osm_value || props.type || 'Place',
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
};

// Returns up to 5 ranked location suggestions from Nominatim (India viewbox priority) + Photon fallback.
export const searchLocations = async (query) => {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  const results = [];
  const seen = new Set();
  const pushUnique = (item) => {
    const key = `${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push(item);
    }
  };

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&viewbox=68.1,37.1,97.4,6.5&q=${encodeURIComponent(trimmed)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        data.forEach((hit) => {
          const lat = Number(parseFloat(hit.lat).toFixed(6));
          const lng = Number(parseFloat(hit.lon).toFixed(6));
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          pushUnique({
            lat,
            lng,
            displayName: formatNominatimLabel(hit, trimmed),
            subtitle: hit.type ? String(hit.type).replace(/_/g, ' ') : 'Location',
          });
        });
      }
    }
  } catch {
    // Fall back to Photon OSM fuzzy search below
  }

  // Fuzzy OSM fallback (handles landmarks, hospitals, partial pharmacy names)
  if (results.length < 3) {
    const photonHits = await searchPhoton(trimmed);
    photonHits.forEach(pushUnique);
  }

  const top = results.slice(0, 5);
  if (top.length > 0) {
    geocodeCache.set(cacheKey, top);
  }
  return top;
};

// Resolves a single top coordinate match for a typed place name.
export const forwardGeocode = async (query) => {
  const hits = await searchLocations(query);
  return hits[0] || null;
};
