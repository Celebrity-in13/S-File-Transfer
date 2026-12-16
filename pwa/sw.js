/* SWB Cloud PWA service worker. It only caches this GitHub Pages app shell.
   Supabase/API/storage requests are cross-origin and are deliberately not cached. */
const SWB_CACHE = 'swb-cloud-shell-v1';
const SWB_BASE = new URL(self.registration.scope).pathname;

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('swb-cloud-shell-') && name !== SWB_CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SWB_BASE)) return;

  // HTML navigations use network-first so users receive the latest app.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SWB_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return (await cache.match(request)) || (await cache.match(SWB_BASE)) || Response.error();
      }
    })());
    return;
  }

  // Cache only same-origin static build assets and PWA assets. Never cache auth/data APIs.
  const isStatic = url.pathname.startsWith(`${SWB_BASE}assets/`) ||
    url.pathname.startsWith(`${SWB_BASE}pwa-icons/`) ||
    url.pathname === `${SWB_BASE}manifest.webmanifest`;
  if (!isStatic) return;

  event.respondWith((async () => {
    const cache = await caches.open(SWB_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  })());
});
