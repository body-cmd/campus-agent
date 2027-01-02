// Bump for every Day release (188, 189, ...); increment the suffix for hotfixes.
const VERSION = '194.0';
const PREFIX = 'campus-agent-shell-';
const CACHE = PREFIX + VERSION;
const OFFLINE = '/static/pwa/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([OFFLINE, '/static/pwa/192.png'])));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function download(request, html) {
  const response = await fetch(request);
  if (response.status === 200 && !response.redirected &&
      (!html || response.headers.get('content-type')?.startsWith('text/html')) &&
      !/private|no-store/i.test(response.headers.get('cache-control') || '')) {
    try { await (await caches.open(CACHE)).put(request, response.clone()); }
    catch { /* Storage limits must not break online browsing. */ }
  }
  return response;
}

async function page(request) {
  try { return await download(request, true); }
  catch {
    const cache = await caches.open(CACHE);
    return await cache.match(request) || await cache.match(OFFLINE) ||
      new Response('当前离线，请联网后刷新。', { headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  }
}

async function asset(request) {
  const hit = await caches.match(request, { cacheName: CACHE }).catch(() => null);
  return hit || download(request, false);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin) return;
  if (request.method !== 'GET' || /^\/(api|chat)(\/|$)/.test(pathname)) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }
  // Landing depends on this public directory. Keep language-specific keys.
  if (pathname === '/campus/schools' && request.mode !== 'navigate') {
    event.respondWith(download(request, false).catch(async error => {
      const hit = await caches.match(request, { cacheName: CACHE });
      if (hit) return hit;
      throw error;
    }));
    return;
  }
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (mapAsset(pathname)) event.respondWith(asset(request));
  else if (pathname.startsWith('/static/') && /\.(css|js|mjs|woff2?|ttf|otf|png|jpe?g|svg|webp|gif|ico|avif)$/i.test(pathname)) {
    event.respondWith(asset(request));
  }
});

function mapAsset(path) {
  return /^\/static\/data\/gdut-map\/[\w.-]+\.(geojson|json)$/.test(path) ||
    path.startsWith('/static/vendor/maplibre/');
}

self.addEventListener('message', event => {
  const {type, dataURL} = event.data || {};
  if (type !== 'cache-map' || !/^\/static\/data\/gdut-map\/campus\.[a-f0-9]+\.geojson$/.test(dataURL)) return;
  event.waitUntil((async () => {
    const files = ['/map', '/static/map.js', '/static/map-view.js', '/static/map-search.js', '/static/map-routing.js',
      '/static/map.css', '/static/pwa/register.js', dataURL,
      '/static/oneko-toggle.js', '/static/vendor/oneko/oneko.js', '/static/vendor/oneko/oneko.gif',
      ...['maplibre-gl.css','maplibre-gl-csp.js','maplibre-gl-csp-worker.js'].map(f => '/static/vendor/maplibre/'+f)];
    let complete = false;
    try {
      const cache = await caches.open(CACHE);
      await Promise.all(files.map(async path => {
        if (!await cache.match(path)) await download(new Request(new URL(path,self.location.origin)),path === '/map');
      }));
      complete = (await Promise.all(files.map(path => cache.match(path)))).every(Boolean);
    } finally { event.ports[0]?.postMessage(complete); }
  })());
});
