/* Browser-first Open-Meteo weather fetcher with 45-min per-school cache.
 * Uses only fixed verified school coordinates from /campus/context (never user GPS/IP).
 * GDUT can retry via the existing campus context endpoint on direct failure.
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

const usable = data => data?.status === 'ok' && Number.isFinite(data.temperature_c) && Number.isFinite(data.weather_code);
const MAX_AGE = 6 * 3600000;

export function weatherTime(data, zh) {
  const label = data.stale ? (zh ? '过期缓存' : 'Stale cache') : data.cached ? (zh ? '缓存' : 'Cached') : '';
  const stamp = typeof data.observed_at === 'string' && data.observed_at
    ? [zh ? '数据时间' : 'Data time', data.observed_at.replace('T',' '), data.timezone]
    : [zh ? '获取时间' : 'Fetched', data.fetched_at];
  return [label, stamp.filter(Boolean).join(' ')].filter(Boolean).join(' · ');
}

export function readCachedWeather(storage, schoolId, now = Date.now(), allowStale = false) {
  if (!storage || !schoolId) return null;
  try {
    const raw = storage.getItem(STORAGE_PREFIX + schoolId);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!usable(entry?.data) || !Number.isFinite(entry.expires_at)) return null;
    const age = now - (entry.expires_at - WEATHER_TTL_MS);
    if (age < 0 || age > MAX_AGE) return null;
    if (age < WEATHER_TTL_MS) return { ...entry.data, cached: true };
    if (!allowStale) return null;
    // Old daily ranges may refer to yesterday.
    return { ...entry.data, cached:true, stale:true, today_high_c:null, today_low_c:null,
      tomorrow_high_c:null, tomorrow_low_c:null };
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

async function requestJSON(fetchImpl, url, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', abort, {once:true});
  const timer = setTimeout(abort, 8000);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Weather HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

// The desk and full card can enter the viewport together. Cancelable
// requests stay independent so one caller cannot abort another.
const pending = new Map();
export function fetchDirectWeather(schoolId, coords, options = {}) {
  if (options.signal || (options.fetchImpl && options.fetchImpl !== globalThis.fetch)) {
    return resolveWeather(schoolId, coords, options);
  }
  const key = JSON.stringify([schoolId,coords?.lat,coords?.lon,coords?.verified]);
  if (!pending.has(key)) {
    pending.set(key, resolveWeather(schoolId, coords, options).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}

async function resolveWeather(
  schoolId,
  coords,
  { storage = null, fetchImpl = globalThis.fetch, signal = undefined, now = Date.now() } = {},
) {
  const verified = coords?.verified && Number.isFinite(coords.lat) && Number.isFinite(coords.lon);
  if (!verified && !(schoolId === 'gdut' && !coords)) {
    return unavailableWeather('unverified_coords', null);
  }
  const cached = readCachedWeather(storage, schoolId, now);
  if (cached) return cached;

  const fetchedAt = new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (typeof fetchImpl !== 'function') {
    return unavailableWeather('unavailable', fetchedAt);
  }
  try {
    if (!verified) throw new Error('Coordinates unavailable');
    const payload = await requestJSON(fetchImpl, buildOpenMeteoUrl(coords.lat, coords.lon), signal);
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
      observed_at: current.time || null,
      fetched_at: fetchedAt,
      cached: false,
      ttl_seconds: Math.round(WEATHER_TTL_MS / 1000),
      attribution: WEATHER_ATTRIBUTION,
      source_url: 'https://open-meteo.com/',
    };
    if (!usable(result)) throw new Error('Incomplete weather');
    writeCachedWeather(storage, schoolId, result, now);
    return result;
  } catch {
    signal?.throwIfAborted();
    if (schoolId === 'gdut') {
      try {
        const {school_id,weather} = await requestJSON(fetchImpl, '/campus/context/gdut', signal);
        if (school_id === schoolId && usable(weather)) {
          const fetched = Date.parse(weather.fetched_at);
          // Preserve the server's original TTL instead of starting a second 45-minute window.
          if (Number.isFinite(fetched) && now - fetched < WEATHER_TTL_MS) {
            writeCachedWeather(storage, schoolId, weather, Math.min(now,fetched));
            return weather;
          }
        }
      } catch { signal?.throwIfAborted(); }
    }
    return readCachedWeather(storage,schoolId,now,true) ?? unavailableWeather('unavailable', fetchedAt);
  }
}
