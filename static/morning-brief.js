/* Pure client-side Open-Meteo weather fetcher with 45-min per-school cache.
 * Uses only fixed verified school coordinates from /campus/context (never user GPS/IP).
 * Fetches directly from the browser so Render cold starts never stall weather.
 */
export const WEATHER_TTL_MS = 45 * 60 * 1000;
export const WEATHER_ATTRIBUTION = 'Weather data by Open-Meteo.com (CC BY 4.0)';
export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const STORAGE_PREFIX = 'campus-agent:weather:v1:';

const WMO_CODES = [
  [[0], 'clear', '晴', 'Clear'],
  [[1, 2], 'partly_cloudy', '多云', 'Partly cloudy'],
  [[3], 'cloudy', '阴', 'Overcast'],
  [[45, 48], 'fog', '雾', 'Fog'],
  [[51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], 'rain', '雨', 'Rain'],
  [[71, 73, 75, 77, 85, 86], 'snow', '雪', 'Snow'],
  [[95, 96, 99], 'storm', '雷暴', 'Thunderstorm'],
];

export function wmoCondition(code) {
  if (typeof code !== 'number' || !Number.isFinite(code)) {
    return { condition: 'unknown', label_zh: '未知', label_en: 'Unknown' };
  }
  for (const [codes, condition, label_zh, label_en] of WMO_CODES) {
    if (codes.includes(code)) return { condition, label_zh, label_en };
  }
  return { condition: 'unknown', label_zh: '未知', label_en: 'Unknown' };
}

export function buildOpenMeteoUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,weather_code,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min',
    forecast_days: '2',
    timezone: 'auto',
  });
  return `${OPEN_METEO_URL}?${params}`;
}

export function beaufortLevel(kmh) {
  if (typeof kmh !== 'number' || !Number.isFinite(kmh) || kmh < 0) return null;
  const thresholds = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  for (let i = 0; i < thresholds.length; i += 1) {
    if (kmh < thresholds[i]) return i;
  }
  return 12;
}

export function readCachedWeather(storage, schoolId, now = Date.now()) {
  if (!storage || !schoolId) return null;
  try {
    const raw = storage.getItem(STORAGE_PREFIX + schoolId);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry.expires_at !== 'number' || entry.expires_at <= now) {
      return null;
    }
    return { ...entry.data, cached: true };
  } catch {
    return null;
  }
}

export function writeCachedWeather(storage, schoolId, data, now = Date.now()) {
  if (!storage || !schoolId || !data) return;
  try {
    storage.setItem(
      STORAGE_PREFIX + schoolId,
      JSON.stringify({ expires_at: now + WEATHER_TTL_MS, data }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function unavailableWeather(status, fetchedAt) {
  return {
    status,
    temperature_c: null,
    weather_code: null,
    wind_speed_kmh: null,
    condition: 'unknown',
    label_zh: status === 'unverified_coords' ? '未核实' : '暂不可用',
    label_en: status === 'unverified_coords' ? 'Unverified' : 'Unavailable',
    fetched_at: fetchedAt,
    cached: false,
    ttl_seconds: Math.round(WEATHER_TTL_MS / 1000),
    attribution: WEATHER_ATTRIBUTION,
    source_url: 'https://open-meteo.com/',
  };
}

export async function fetchDirectWeather(
  schoolId,
  coords,
  { storage = null, fetchImpl = globalThis.fetch, signal = undefined, now = Date.now() } = {},
) {
  if (!coords?.verified || typeof coords.lat !== 'number' || typeof coords.lon !== 'number') {
    return unavailableWeather('unverified_coords', null);
  }
  const cached = readCachedWeather(storage, schoolId, now);
  if (cached) return cached;

  const fetchedAt = new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (typeof fetchImpl !== 'function') {
    return unavailableWeather('unavailable', fetchedAt);
  }
  try {
    const resp = await fetchImpl(buildOpenMeteoUrl(coords.lat, coords.lon), { signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const payload = await resp.json();
    const current = payload?.current || {};
    const daily = payload?.daily || {};
    const maxArr = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
    const minArr = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
    const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const code = typeof current.weather_code === 'number' ? current.weather_code : null;
    const { condition, label_zh, label_en } = wmoCondition(code);
    const result = {
      status: 'ok',
      temperature_c: typeof current.temperature_2m === 'number' ? current.temperature_2m : null,
      weather_code: code,
      wind_speed_kmh: typeof current.wind_speed_10m === 'number' ? current.wind_speed_10m : null,
      today_high_c: numOrNull(maxArr[0]),
      today_low_c: numOrNull(minArr[0]),
      tomorrow_high_c: numOrNull(maxArr[1]),
      tomorrow_low_c: numOrNull(minArr[1]),
      condition,
      label_zh,
      label_en,
      timezone: payload?.timezone || null,
      fetched_at: fetchedAt,
      cached: false,
      ttl_seconds: Math.round(WEATHER_TTL_MS / 1000),
      attribution: WEATHER_ATTRIBUTION,
      source_url: 'https://open-meteo.com/',
    };
    writeCachedWeather(storage, schoolId, result, now);
    return result;
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    return unavailableWeather('unavailable', fetchedAt);
  }
}
