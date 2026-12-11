/*
 * S File Project service worker — v3
 *
 * The portal requires an internet connection for Supabase Auth, API and Storage.
 * This worker intentionally does not cache config.js, API responses, uploads,
 * signed URLs, or app-shell assets. This avoids stale credentials/configuration
 * and prevents a missing optional icon from breaking the worker installation.
 */
const CACHE_PREFIX = "s-file-project-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;

self.addEventListener("install", (event) => {
  // Activate the updated worker immediately. No fragile cache.addAll() step.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Remove caches created by earlier S File Project versions.
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map((name) => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

// No fetch interception: browser network requests go directly to GitHub Pages
// and Supabase. This keeps config.js fresh and avoids consuming Response bodies.
