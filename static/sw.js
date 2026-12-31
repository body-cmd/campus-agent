// Bump for every Day release (188, 189, ...); increment the suffix for hotfixes.
const VERSION = '189.0';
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
  else if (pathname.startsWith('/static/') && /\.(css|js|mjs|woff2?|ttf|otf|png|jpe?g|svg|webp|gif|ico|avif)$/i.test(pathname)) {
    event.respondWith(asset(request));
  }
});
