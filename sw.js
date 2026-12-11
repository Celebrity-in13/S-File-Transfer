/* S File Project service worker — recovery release.
   Do not cache the app shell, config.js, APIs, or Storage responses.
   The app is online-first; a stale cached config must never block Admin login.
*/
const CACHE_PREFIX = "s-file-project-";
const CACHE_NAME = `${CACHE_PREFIX}login-recovery-v4`;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map((name) => caches.delete(name))
    );
    await self.clients.claim();
  })());
});
// Deliberately no fetch handler. Every page script/config/API request goes to network.
