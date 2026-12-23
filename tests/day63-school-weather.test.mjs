import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { beaufortLevel, buildOpenMeteoUrl, fetchDirectWeather } from '../static/morning-brief.js';
import { buildWeatherView } from '../static/school-weather.js';

test('Day 63 Open-Meteo URL requests current + 2-day daily high/low and parses wind force', async () => {
  const url = buildOpenMeteoUrl(23.039, 113.396);
  assert.match(url, /daily=temperature_2m_max%2Ctemperature_2m_min/);
  assert.match(url, /forecast_days=2/);
  assert.equal(beaufortLevel(5.4), 1);
  assert.equal(beaufortLevel(15), 3);

  const data = await fetchDirectWeather(
    'gdut',
    { verified: true, lat: 23.039, lon: 113.396 },
    {
      fetchImpl: async () => ({
        ok: true,
        async json() {
          return {
            timezone: 'Asia/Shanghai',
            current: { temperature_2m: 19.6, weather_code: 2, wind_speed_10m: 8.5 },
            daily: { temperature_2m_max: [23.4, 24.8], temperature_2m_min: [14.2, 15.1] },
          };
        },
      }),
    },
  );
  const view = buildWeatherView(data, 'zh-CN');
  assert.equal(view.unavailable, false);
  assert.equal(view.tempText, '19.6°C');
  assert.equal(view.conditionText, '多云');
  assert.equal(view.windText, '2 级 · 8.5 km/h');
  assert.equal(view.todayRange, '14° / 23°');
  assert.equal(view.tomorrowRange, '15° / 25°');
  assert.match(view.attribution, /Open-Meteo\.com/);
});

test('Day 63 buildWeatherView returns clear fallback when offline or unavailable', () => {
  const view = buildWeatherView({ status: 'unavailable' }, 'zh-CN');
  assert.equal(view.unavailable, true);
  assert.equal(view.message, '天气暂不可用');
  assert.equal(buildWeatherView(null, 'zh-CN').message, '天气暂不可用');
});

test('Day 63 wires static school-coords and weather card without backend weather calls or new colors', () => {
  const coords = JSON.parse(readFileSync(new URL('../static/data/school-coords.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(coords).length, 100);
  assert.equal(coords.gdut.verified, true);

  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="school-weather"/);
  assert.match(html, /mountSchoolWeatherCard/);

  const js = readFileSync(new URL('../static/school-weather.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /\/campus\/context/);
  assert.match(js, /IntersectionObserver/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d63Css = css.slice(css.indexOf('/* Day 63'));
  assert.doesNotMatch(d63Css, /#a63224/i);
  assert.match(d63Css, /prefers-reduced-motion:reduce/);
});
