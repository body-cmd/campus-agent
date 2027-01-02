import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  WEATHER_ATTRIBUTION,
  WEATHER_TTL_MS,
  buildOpenMeteoUrl,
  fetchDirectWeather,
  wmoCondition,
  weatherTime,
} from '../static/morning-brief.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };
}

test('direct Open-Meteo fetch uses fixed coords, CC BY 4.0 attribution, and 45-min cache', async () => {
  const storage = memoryStorage();
  const seenUrls = [];
  const fetchImpl = async url => {
    seenUrls.push(String(url));
    return {
      ok: true,
      async json() {
        return {
          timezone: 'Asia/Shanghai',
          current: { temperature_2m: 18.2, weather_code: 2, wind_speed_10m: 5.4 },
        };
      },
    };
  };
  const coords = { verified: true, lat: 23.039, lon: 113.396 };
  const t0 = 1_700_000_000_000;
  const first = await fetchDirectWeather('gdut', coords, { storage, fetchImpl, now: t0 });
  const second = await fetchDirectWeather('gdut', coords, { storage, fetchImpl, now: t0 + 10_000 });
  assert.equal(seenUrls.length, 1);
  assert.equal(seenUrls[0], buildOpenMeteoUrl(23.039, 113.396));
  assert.equal(first.status, 'ok');
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(first.condition, 'partly_cloudy');
  assert.ok(first.attribution.includes('CC BY 4.0'));
  assert.equal(first.attribution, WEATHER_ATTRIBUTION);
  assert.ok(first.fetched_at.endsWith('Z'));
  assert.ok(WEATHER_TTL_MS >= 30 * 60 * 1000 && WEATHER_TTL_MS <= 60 * 60 * 1000);

  // After TTL expires, refreshes from Open-Meteo
  const third = await fetchDirectWeather('gdut', coords, { storage, fetchImpl, now: t0 + WEATHER_TTL_MS + 1 });
  assert.equal(seenUrls.length, 2);
  assert.equal(third.cached, false);
});

test('direct Open-Meteo fails soft on unverified coords or network error', async () => {
  const unv = await fetchDirectWeather('cau', { verified: false, lat: null, lon: null });
  assert.equal(unv.status, 'unverified_coords');
  assert.equal(unv.label_zh, '未核实');
  const err = await fetchDirectWeather('gdut', { verified: true, lat: 23.039, lon: 113.396 }, {
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(err.status, 'unavailable');
  assert.equal(wmoCondition(95).condition, 'storm');
});

test('Morning Brief CSS enforces fixed-height skeleton, 4px scale, reduced motion, and 1 vermilion accent', () => {
  const css = readFileSync(new URL('../static/bento.css', import.meta.url), 'utf8');
  assert.match(css, /\.morning-brief\{[^}]*padding:16px 24px/);
  assert.match(css, /#morning-brief-body\{[^}]*min-height:64px/);
  assert.match(css, /\.mb-skeleton\{[^}]*prefers-reduced-motion|@media\(prefers-reduced-motion:reduce\)\{\.mb-skeleton\{animation:none\}\}/);
  const mbBlock = css.slice(css.indexOf('.morning-brief'), css.indexOf('.passport-card'));
  assert.equal((mbBlock.match(/#a63224/gi) || []).length, 1);
  const js = readFileSync(new URL('../static/bento.js', import.meta.url), 'utf8');
  assert.match(js, /include_weather=false/);
  assert.match(js, /未核实快照，请核对来源/);
});

test('GDUT direct failure uses same-school Open-Meteo and preserves server observation and expiry', async () => {
  const storage = memoryStorage();
  const coords = {verified:true,lat:23.039,lon:113.396};
  const now = Date.parse('2027-01-02T05:09:00Z');
  const weather = {status:'ok',temperature_c:14.7,weather_code:2,label_zh:'多云',cached:true,
    timezone:'Asia/Shanghai',observed_at:'2027-01-02T13:00',fetched_at:'2027-01-02T05:01:00Z'};
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    if (url.startsWith('https:')) throw new TypeError('Failed to fetch');
    return Response.json({school_id:'gdut',weather});
  };
  const result = await fetchDirectWeather('gdut',coords,{storage,fetchImpl,now});
  assert.deepEqual(calls,[buildOpenMeteoUrl(coords.lat,coords.lon),'/campus/context/gdut']);
  assert.equal(result.temperature_c,14.7);
  assert.match(weatherTime(result,true),/缓存.*13:00 Asia\/Shanghai/);
  const offline = async () => { throw new TypeError('offline'); };
  const stale = await fetchDirectWeather('gdut',coords,{storage,fetchImpl:offline,now:now+40*60000});
  assert.equal(stale.stale,true);
  assert.match(weatherTime(stale,false),/Stale cache/);
});

test('expired GDUT reading survives failed refresh but not indefinitely or across schools', async () => {
  const storage = memoryStorage(), now = Date.now();
  const coords = {verified:true,lat:23.039,lon:113.396};
  const fetchImpl = async () => Response.json({current:{temperature_2m:14.7,weather_code:2,time:'2027-01-02T13:00'},
    timezone:'Asia/Shanghai',daily:{temperature_2m_max:[20,22]}});
  const fresh = await fetchDirectWeather('gdut',coords,{storage,fetchImpl,now});
  assert.equal(fresh.observed_at,'2027-01-02T13:00');
  const fail = async () => Response.json({current:{}});
  const read = (id,age) => fetchDirectWeather(id,coords,{storage,fetchImpl:fail,now:now+age});
  const stale = await read('gdut',WEATHER_TTL_MS+1);
  assert.equal(stale.temperature_c,14.7);
  assert.equal(stale.today_high_c,null);
  assert.match(weatherTime(stale,true),/过期缓存/);
  assert.equal((await read('gdut',7*3600000)).status,'unavailable');
  assert.equal((await read('scut',WEATHER_TTL_MS+1)).status,'unavailable');
});
