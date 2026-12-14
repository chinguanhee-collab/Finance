import type { ItemSuggestion } from '../types';

export interface UserCoords {
  lat: number;
  lng: number;
}

export interface AtPlaceParse {
  active: boolean;
  foodPrefix: string;
  placeQuery: string;
  atIndex: number;
}

export interface PlaceResult {
  id: string;
  name: string;
  subtitle: string;
  categoryLabel?: string;
  lat?: number;
  lng?: number;
  distanceMeters?: number;
  mapsUrl: string;
  source: 'saved' | 'google' | 'nearby';
}

export type PlaceCandidate = PlaceResult & {
  osmClass?: string;
  osmType?: string;
};

const POI_TYPES = new Set([
  'mall',
  'restaurant',
  'fast_food',
  'cafe',
  'food_court',
  'bakery',
  'coffee',
  'supermarket',
  'convenience',
  'department_store',
  'marketplace',
  'bar',
  'pub',
  'ice_cream',
  'shopping_centre',
  'commercial',
  'retail',
  'cinema',
  'hospital',
  'clinic',
  'pharmacy',
  'station',
  'hawker_centre',
  'beverage',
  'confectionery',
]);

const ROAD_OR_INFRA_TYPES = new Set([
  'highway',
  'residential',
  'service',
  'secondary',
  'primary',
  'tertiary',
  'footway',
  'cycleway',
  'path',
  'bus_stop',
  'atm',
  'parking',
  'boundary',
]);

const LOCATION_CACHE_MS = 300_000;
let cachedCoords: { coords: UserCoords; timestamp: number } | null = null;

/**
 * Parses an Item/place string for an active `@place` trigger using the last `@`.
 */
export function parseAtPlaceQuery(input: string): AtPlaceParse {
  const atIndex = input.lastIndexOf('@');
  if (atIndex === -1) {
    return {
      active: false,
      foodPrefix: input.trim(),
      placeQuery: '',
      atIndex: -1,
    };
  }
  return {
    active: true,
    foodPrefix: input.slice(0, atIndex).trim(),
    placeQuery: input.slice(atIndex + 1).trim(),
    atIndex,
  };
}

/**
 * Applies a selected place name while preserving any food prefix typed before `@`.
 */
export function applyPlaceSelection(input: string, placeName: string): string {
  const { foodPrefix } = parseAtPlaceQuery(input);
  const cleanName = placeName.trim();
  if (!cleanName) return foodPrefix;
  if (foodPrefix) {
    return `${foodPrefix} @${cleanName}`;
  }
  return cleanName;
}

/**
 * Computes Haversine great-circle distance in meters between two coordinates.
 */
export function haversineMeters(a: UserCoords, b: UserCoords): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Formats distance in meters into a short display badge.
 */
export function formatDistance(meters?: number): string {
  if (meters === undefined || !Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  if (meters < 100_000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000)} km`;
}

/**
 * Builds a universal Google Maps search URL that opens in Google Maps on iOS/Android/Desktop.
 */
export function buildGoogleMapsSearchUrl(query: string, coords?: UserCoords | null): string {
  const q = query.trim();
  if (q) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
  }
  return 'https://www.google.com/maps';
}

/**
 * Extracts and ranks unique `@place` names from the user's historical items.
 */
export function extractSavedPlaces(suggestions: ItemSuggestion[]): PlaceResult[] {
  const map = new Map<string, { name: string; count: number; topCount: number }>();

  for (const s of suggestions) {
    const idx = s.item.lastIndexOf('@');
    if (idx === -1) continue;
    const rawPlace = s.item.slice(idx + 1).trim();
    if (!rawPlace) continue;
    const key = rawPlace.toLowerCase();
    const itemCount = s.count || 1;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { name: rawPlace, count: itemCount, topCount: itemCount });
    } else {
      existing.count += itemCount;
      if (itemCount >= existing.topCount) {
        existing.topCount = itemCount;
        existing.name = rawPlace;
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 20)
    .map((entry, idx) => ({
      id: `saved-${idx}-${entry.name.toLowerCase()}`,
      name: entry.name,
      subtitle: entry.count > 1 ? `Previously logged · ${entry.count}×` : 'Previously logged',
      mapsUrl: buildGoogleMapsSearchUrl(entry.name),
      source: 'saved' as const,
    }));
}

function scorePlaceCandidate(
  candidate: PlaceCandidate,
  query: string
): number {
  const q = query.trim().toLowerCase();
  const nameLower = candidate.name.trim().toLowerCase();
  const typeLower = (candidate.osmType || '').toLowerCase();
  const classLower = (candidate.osmClass || '').toLowerCase();

  let score = 0;

  if (POI_TYPES.has(typeLower) || classLower === 'amenity' || classLower === 'shop') {
    score += 35;
  }
  if (
    ROAD_OR_INFRA_TYPES.has(typeLower) ||
    ROAD_OR_INFRA_TYPES.has(classLower)
  ) {
    score -= 45;
  }

  if (q) {
    if (nameLower === q) {
      score += 25;
    } else if (nameLower.startsWith(q)) {
      score += 18;
    } else if (nameLower.includes(q)) {
      score += 10;
    }
  }

  if (candidate.distanceMeters !== undefined && Number.isFinite(candidate.distanceMeters)) {
    const d = candidate.distanceMeters;
    if (d < 1000) {
      score += 40;
    } else if (d < 5000) {
      score += 32;
    } else if (d < 15000) {
      score += 24;
    } else if (d < 50000) {
      score += 14;
    } else if (d > 100_000) {
      score -= 50;
    }
    if (d <= 60_000) {
      score -= Math.min(12, d / 5000);
    }
  }

  return score;
}

/**
 * Ranks and deduplicates nearby place candidates by POI relevance, text match, and distance.
 */
export function rankAndDedupePlaces(
  candidates: PlaceCandidate[],
  query: string,
  coords?: UserCoords | null,
  limit = 6
): PlaceResult[] {
  const withDistances: PlaceCandidate[] = candidates
    .filter((c) => Boolean(c.name && c.name.trim()))
    .map((c) => {
      const hasCoords =
        coords &&
        typeof c.lat === 'number' &&
        Number.isFinite(c.lat) &&
        typeof c.lng === 'number' &&
        Number.isFinite(c.lng);
      return {
        ...c,
        name: c.name.trim(),
        distanceMeters: hasCoords
          ? haversineMeters(coords!, { lat: c.lat!, lng: c.lng! })
          : c.distanceMeters,
      };
    });

  const nonHighway = withDistances.filter((c) => {
    const cls = (c.osmClass || '').toLowerCase();
    const typ = (c.osmType || '').toLowerCase();
    return cls !== 'highway' && !ROAD_OR_INFRA_TYPES.has(cls) && !ROAD_OR_INFRA_TYPES.has(typ);
  });
  const pool = nonHighway.length > 0 ? nonHighway : withDistances;

  const deduped: PlaceCandidate[] = [];
  for (const cand of pool) {
    const normName = cand.name.toLowerCase();
    const matchIdx = deduped.findIndex((existing) => {
      if (existing.name.toLowerCase() !== normName) return false;
      if (
        existing.lat !== undefined &&
        existing.lng !== undefined &&
        cand.lat !== undefined &&
        cand.lng !== undefined
      ) {
        return (
          haversineMeters(
            { lat: existing.lat, lng: existing.lng },
            { lat: cand.lat, lng: cand.lng }
          ) <= 200
        );
      }
      return true;
    });

    if (matchIdx === -1) {
      deduped.push(cand);
    } else {
      const existing = deduped[matchIdx];
      const existingScore = scorePlaceCandidate(existing, query) + (existing.subtitle ? 2 : 0);
      const candScore = scorePlaceCandidate(cand, query) + (cand.subtitle ? 2 : 0);
      if (candScore > existingScore) {
        deduped[matchIdx] = cand;
      }
    }
  }

  return deduped
    .map((cand) => ({ cand, score: scorePlaceCandidate(cand, query) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ cand }) => {
      const { osmClass: _osmClass, osmType: _osmType, ...clean } = cand;
      return clean;
    });
}

/**
 * Requests user geolocation (cached in memory for 5 minutes unless forceRefresh is true).
 */
export function requestUserLocation(forceRefresh = false): Promise<UserCoords> {
  if (
    !forceRefresh &&
    cachedCoords &&
    Date.now() - cachedCoords.timestamp < LOCATION_CACHE_MS
  ) {
    return Promise.resolve(cachedCoords.coords);
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.reject(new Error('Geolocation is not supported in this browser.'));
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: UserCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        cachedCoords = { coords, timestamp: Date.now() };
        resolve(coords);
      },
      (err) => {
        reject(new Error(err.message || 'Location permission denied.'));
      },
      {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: LOCATION_CACHE_MS,
      }
    );
  });
}

interface NominatimAddress {
  road?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
}

interface NominatimSearchItem {
  place_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  category?: string;
  class?: string;
  type?: string;
  address?: NominatimAddress;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    osm_key?: string;
    osm_value?: string;
    street?: string;
    district?: string;
    city?: string;
  };
}

interface GooglePlaceV1 {
  id?: string;
  displayName?: { text?: string };
  shortFormattedAddress?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string;
  primaryTypeDisplayName?: { text?: string };
}

function buildSubtitle(parts: Array<string | undefined>): string {
  const unique: string[] = [];
  for (const p of parts) {
    const clean = p?.trim();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
  }
  return unique.join(', ');
}

async function searchGooglePlaces(opts: {
  query: string;
  coords: UserCoords | null;
  apiKey: string;
  signal?: AbortSignal;
}): Promise<PlaceResult[]> {
  const trimmedQuery = opts.query.trim();
  const fieldMask =
    'places.id,places.displayName,places.shortFormattedAddress,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName';

  let endpoint = '';
  let body: Record<string, unknown> = {};

  if (trimmedQuery.length >= 2) {
    endpoint = 'https://places.googleapis.com/v1/places:searchText';
    body = {
      textQuery: trimmedQuery,
      maxResultCount: 6,
      ...(opts.coords
        ? {
            locationBias: {
              circle: {
                center: { latitude: opts.coords.lat, longitude: opts.coords.lng },
                radius: 5000,
              },
            },
          }
        : {}),
    };
  } else if (opts.coords) {
    endpoint = 'https://places.googleapis.com/v1/places:searchNearby';
    body = {
      includedTypes: [
        'restaurant',
        'cafe',
        'fast_food_restaurant',
        'food_court',
        'bakery',
        'coffee_shop',
        'shopping_mall',
        'supermarket',
        'convenience_store',
      ],
      maxResultCount: 6,
      rankPreference: 'DISTANCE',
      locationRestriction: {
        circle: {
          center: { latitude: opts.coords.lat, longitude: opts.coords.lng },
          radius: 1500,
        },
      },
    };
  } else {
    return [];
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': opts.apiKey,
      'X-Goog-FieldMask': fieldMask,
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  });

  if (!res.ok) {
    throw new Error(`Google Places HTTP ${res.status}`);
  }

  const data = (await res.json()) as { places?: GooglePlaceV1[] };
  const places = data.places || [];

  return places
    .map((p, idx): PlaceResult | null => {
      const name = p.displayName?.text?.trim();
      if (!name) return null;
      const lat = p.location?.latitude;
      const lng = p.location?.longitude;
      const distanceMeters =
        opts.coords && typeof lat === 'number' && typeof lng === 'number'
          ? haversineMeters(opts.coords, { lat, lng })
          : undefined;
      return {
        id: p.id || `google-${idx}-${name.toLowerCase()}`,
        name,
        subtitle: p.shortFormattedAddress || p.formattedAddress || '',
        categoryLabel: p.primaryTypeDisplayName?.text,
        lat,
        lng,
        distanceMeters,
        mapsUrl: p.googleMapsUri || buildGoogleMapsSearchUrl(name, opts.coords),
        source: 'google',
      };
    })
    .filter((item): item is PlaceResult => item !== null);
}

async function searchOsmNearby(opts: {
  query: string;
  coords: UserCoords | null;
  signal?: AbortSignal;
}): Promise<PlaceResult[]> {
  const trimmedQuery = opts.query.trim();

  if (trimmedQuery.length >= 2) {
    const nomParams = new URLSearchParams({
      q: trimmedQuery,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '8',
    });
    if (opts.coords) {
      const d = 0.12;
      nomParams.set(
        'viewbox',
        `${opts.coords.lng - d},${opts.coords.lat + d},${opts.coords.lng + d},${opts.coords.lat - d}`
      );
      nomParams.set('bounded', '0');
    }

    const phoParams = new URLSearchParams({
      q: trimmedQuery,
      limit: '8',
      lang: 'en',
    });
    if (opts.coords) {
      phoParams.set('lat', String(opts.coords.lat));
      phoParams.set('lon', String(opts.coords.lng));
    }

    const [nomRes, phoRes] = await Promise.allSettled([
      fetch(`https://nominatim.openstreetmap.org/search?${nomParams.toString()}`, {
        signal: opts.signal,
      }).then((r) => {
        if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
        return r.json() as Promise<NominatimSearchItem[]>;
      }),
      fetch(`https://photon.komoot.io/api/?${phoParams.toString()}`, {
        signal: opts.signal,
      }).then((r) => {
        if (!r.ok) throw new Error(`Photon HTTP ${r.status}`);
        return r.json() as Promise<{ features?: PhotonFeature[] }>;
      }),
    ]);

    const candidates: PlaceCandidate[] = [];

    if (nomRes.status === 'fulfilled' && Array.isArray(nomRes.value)) {
      for (const item of nomRes.value) {
        const name = item.name?.trim() || item.display_name?.split(',')[0]?.trim();
        if (!name) continue;
        const lat = item.lat ? Number(item.lat) : undefined;
        const lng = item.lon ? Number(item.lon) : undefined;
        const subtitle = buildSubtitle([
          item.address?.road,
          item.address?.suburb || item.address?.neighbourhood,
          item.address?.city || item.address?.town,
        ]);
        candidates.push({
          id: `nom-${item.place_id ?? name.toLowerCase()}`,
          name,
          subtitle: subtitle || item.display_name || '',
          categoryLabel: item.type ? item.type.replace(/_/g, ' ') : undefined,
          lat: Number.isFinite(lat) ? lat : undefined,
          lng: Number.isFinite(lng) ? lng : undefined,
          mapsUrl: buildGoogleMapsSearchUrl(
            subtitle ? `${name}, ${subtitle}` : name,
            opts.coords
          ),
          source: 'nearby',
          osmClass: item.category || item.class,
          osmType: item.type,
        });
      }
    }

    if (phoRes.status === 'fulfilled' && Array.isArray(phoRes.value?.features)) {
      for (const feat of phoRes.value.features) {
        const p = feat.properties;
        const name = p?.name?.trim();
        if (!name) continue;
        const coordPair = feat.geometry?.coordinates;
        const lng = coordPair ? Number(coordPair[0]) : undefined;
        const lat = coordPair ? Number(coordPair[1]) : undefined;
        const subtitle = buildSubtitle([p?.street, p?.district || p?.city]);
        candidates.push({
          id: `pho-${p?.osm_id ?? name.toLowerCase()}`,
          name,
          subtitle,
          categoryLabel: p?.osm_value ? p.osm_value.replace(/_/g, ' ') : undefined,
          lat: Number.isFinite(lat) ? lat : undefined,
          lng: Number.isFinite(lng) ? lng : undefined,
          mapsUrl: buildGoogleMapsSearchUrl(
            subtitle ? `${name}, ${subtitle}` : name,
            opts.coords
          ),
          source: 'nearby',
          osmClass: p?.osm_key,
          osmType: p?.osm_value,
        });
      }
    }

    return rankAndDedupePlaces(candidates, trimmedQuery, opts.coords, 6);
  }

  if (opts.coords) {
    const revParams = new URLSearchParams({
      format: 'jsonv2',
      zoom: '18',
      lat: String(opts.coords.lat),
      lon: String(opts.coords.lng),
      addressdetails: '1',
    });
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?${revParams.toString()}`,
      { signal: opts.signal }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as NominatimSearchItem;
    const name =
      data.name?.trim() ||
      data.address?.road?.trim() ||
      data.display_name?.split(',')[0]?.trim();
    if (!name) return [];
    const lat = data.lat ? Number(data.lat) : opts.coords.lat;
    const lng = data.lon ? Number(data.lon) : opts.coords.lng;
    const subtitle = buildSubtitle([
      data.address?.road && data.address.road !== name ? data.address.road : undefined,
      data.address?.suburb || data.address?.neighbourhood || data.address?.city,
    ]);
    return [
      {
        id: `rev-${data.place_id ?? 'current'}`,
        name,
        subtitle: subtitle || 'Current location',
        categoryLabel: data.type ? data.type.replace(/_/g, ' ') : undefined,
        lat,
        lng,
        distanceMeters: haversineMeters(opts.coords, { lat, lng }),
        mapsUrl: buildGoogleMapsSearchUrl(name, opts.coords),
        source: 'nearby',
      },
    ];
  }

  return [];
}

/**
 * Searches nearby shops/places via Google Places API (New) if an API key is configured,
 * falling back to built-in zero-key OpenStreetMap Nominatim + Photon search.
 */
export async function searchNearbyPlaces(opts: {
  query: string;
  coords: UserCoords | null;
  googleApiKey?: string;
  signal?: AbortSignal;
}): Promise<{ places: PlaceResult[]; provider: 'google' | 'nearby'; warning?: string }> {
  const apiKey = opts.googleApiKey?.trim();
  let warning: string | undefined;

  if (apiKey) {
    try {
      const googlePlaces = await searchGooglePlaces({
        query: opts.query,
        coords: opts.coords,
        apiKey,
        signal: opts.signal,
      });
      return { places: googlePlaces, provider: 'google' };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      warning = 'Google Places key failed — showing built-in nearby results';
    }
  }

  const nearbyPlaces = await searchOsmNearby({
    query: opts.query,
    coords: opts.coords,
    signal: opts.signal,
  });
  return { places: nearbyPlaces, provider: 'nearby', warning };
}
