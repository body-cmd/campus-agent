import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  WEATHER_ATTRIBUTION,
  WEATHER_TTL_MS,
  buildOpenMeteoUrl,
  fetchDirectWeather,
  wmoCondition,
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
