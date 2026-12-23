import config from '../../../config/config.js';

type GeocodeResult = { lat: number; lon: number };
type AreaBoundResult = { minLat: number; minLon: number; maxLat: number; maxLon: number };

const geocodeCache = new Map<string, { value: GeocodeResult | null; expiresAt: number }>();
const areaBoundCache = new Map<string, { value: AreaBoundResult | null; expiresAt: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

const withTimeout = async (url: string, headers: Record<string, string>, timeoutMs = 5000): Promise<Response | null> => {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetch(url, { headers, signal: controller.signal });
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
};

const toFiniteNumber = (value: unknown): number | null => {
	const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
	return Number.isFinite(n) ? n : null;
};

/**
 * Geocode an address string to latitude and longitude using OpenStreetMap Nominatim.
 * Returns null if no result is found.
 */
async function getLatLonFromAddress(
	address: string
): Promise<GeocodeResult | null> {
	if (!address || typeof address !== 'string') return null;
	const key = address.trim().toLowerCase();
	if (!key) return null;
	const cached = geocodeCache.get(key);
	if (cached && cached.expiresAt > Date.now()) return cached.value;

	const query = encodeURIComponent(address.trim());
	const url = `https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1`;
	const userAgent = `${config.APP_NAME}/${config.APP_VERSION} (${config.GEOCODER_USER_AGENT})`;

	const headers: Record<string, string> = {
		'Accept-Language': 'en',
		'User-Agent': userAgent,
	};

	const res = await withTimeout(url, headers);
	if (!res || !res.ok) {
		geocodeCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
		return null;
	}

	try {
		const data = await res.json();
		if (!Array.isArray(data) || data.length === 0) {
			geocodeCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
			return null;
		}

		const first = data[0];
		const lat = toFiniteNumber(first?.lat);
		const lon = toFiniteNumber(first?.lon);

		const value = lat !== null && lon !== null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
			? { lat, lon }
			: null;
		geocodeCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
		return value;
	} catch {
		geocodeCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
		return null;
	}
}

async function getAreaBound(
	name: string
): Promise<AreaBoundResult | null> {
	if (!name || typeof name !== 'string') return null;
	const key = name.trim().toLowerCase();
	if (!key) return null;
	const cached = areaBoundCache.get(key);
	if (cached && cached.expiresAt > Date.now()) return cached.value;

	const query = encodeURIComponent(name.trim());
	const url  = `https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1`;
	const userAgent = `${config.APP_NAME}/${config.APP_VERSION} (${config.GEOCODER_USER_AGENT})`;
	const headers: Record<string, string> = {
		'Accept-Language': 'en',
		'User-Agent': userAgent,
	};

	const res = await withTimeout(url, headers);
	if (!res || !res.ok) {
		areaBoundCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
		return null;
	}

	try {
		const data = await res.json();
		if (!Array.isArray(data) || data.length === 0) {
			areaBoundCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
			return null;
		}

		const boundingBox = data[0]?.boundingbox;
		if (!Array.isArray(boundingBox) || boundingBox.length < 4) {
			areaBoundCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
			return null;
		}

		const minLat = toFiniteNumber(boundingBox[0]);
		const maxLat = toFiniteNumber(boundingBox[1]);
		const minLon = toFiniteNumber(boundingBox[2]);
		const maxLon = toFiniteNumber(boundingBox[3]);

		const value =
			minLat !== null && maxLat !== null && minLon !== null && maxLon !== null &&
			minLat >= -90 && maxLat <= 90 && minLon >= -180 && maxLon <= 180 &&
			minLat <= maxLat && minLon <= maxLon
				? { minLat, maxLat, minLon, maxLon }
				: null;
		areaBoundCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
		return value;
	} catch {
		areaBoundCache.set(key, { value: null, expiresAt: Date.now() + CACHE_TTL_MS });
		return null;
	}
}

export default {
	getLatLonFromAddress,
	getAreaBound
};
