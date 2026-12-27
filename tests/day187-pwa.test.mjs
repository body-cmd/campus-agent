import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../static/' + path, import.meta.url));
const manifest = JSON.parse(read('manifest.webmanifest'));
const sw = String(read('sw.js'));

test('standalone home uses the paper palette', () => {
  assert.equal(manifest.name, '高校校园助手');
  assert.equal(manifest.short_name, '校园助手');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.theme_color, manifest.background_color);
  assert.ok(String(read('glass.css')).includes('--cb-paper:' + manifest.theme_color));
});

test('local PNG headers match declared icon dimensions', () => {
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192','512x512','512x512']);
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    assert.match(icon.src, /^\/static\/pwa\//);
    const png = read(icon.src.slice(8));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
});

test('entry wires manifest, iOS metadata and root worker', () => {
  const html = String(read('index.html'));
  for (const tag of ['manifest.webmanifest','apple-touch-icon','apple-mobile-web-app-capable','apple-mobile-web-app-status-bar-style','/static/pwa/register.js']) assert.ok(html.includes(tag));
  assert.match(String(read('pwa/register.js')), /serviceWorker.register\('\/sw.js'/);
  assert.match(sw, /const VERSION = '[0-9.]+'/);
  assert.match(String(read('pwa/offline.html')), /离线/);
});

test('sensitive routes bypass caches, static assets prefer cache and navigation falls back offline', async () => {
  const listeners = {}, calls = [];
  const origin = 'https://example.org';
  const cache = {match: async key => typeof key === 'string' ? 'offline' : undefined};
  vm.runInNewContext(sw, {
    URL, self: {location:{origin}, addEventListener:(key,fn) => listeners[key] = fn},
    fetch: async (req, opts) => { calls.push(opts?.cache); throw Error('offline'); },
    caches: {open: async () => cache, match: async () => 'cached'},
  });
  function run(path, method='GET', mode='navigate') {
    let result;
    listeners.fetch({request:{url:origin+path, method, mode}, respondWith:p => {result=p;}});
    return result;
  }
  for (const path of ['/api/account','/api/aid/all','/api/private.js','/chat']) {
    await assert.rejects(run(path, path === '/chat' ? 'POST' : 'GET'), /offline/);
    assert.equal(calls.pop(), 'no-store');
  }
  assert.equal(await run('/static/app.js','GET','cors'), 'cached');
  assert.equal(calls.length, 0);
  assert.equal(await run('/planner'), 'offline');
  assert.equal(calls.length, 1);
});
