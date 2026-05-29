// service-worker.js
// Phase 1 stub — will be expanded in Phase 6 to cache all assets + model files

const CACHE_NAME = 'croplens-v1';

// Files to cache on install (expand this list in Phase 6)
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './utils/camera.js',
  './utils/upload.js',
  './utils/inference.js',
  './manifest.json',
];

// ── Install: cache core assets ───────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Pre-caching assets');
      return cache.addAll(PRECACHE_ASSETS);
    })
  );
  self.skipWaiting();
});

// ── Activate: clean up old caches ────────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// ── Fetch: serve from cache, fall back to network ─────────────────────────────
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).catch(() => {
        // TODO Phase 6: return a proper offline fallback page
        console.warn('[SW] Fetch failed and no cache hit for:', event.request.url);
      });
    })
  );
});
