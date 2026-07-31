// service-worker.js
// Phase 6 — deterministic caching, reliable offline support

const CACHE_NAME     = 'cropguard-v3';
const CDN_CACHE_NAME = 'cropguard-cdn-v3';

// ── Local app files ───────────────────────────────────────────────────────────
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './utils/camera.js',
  './utils/upload.js',
  './utils/inference.js',
  './utils/metrics.js',
  './manifest.json',
  './models/model.json',
  './models/group1-shard1of3.bin',
  './models/group1-shard2of3.bin',
  './models/group1-shard3of3.bin',
  './models/labels.json',
];

// ── CDN scripts (pinned versions) ─────────────────────────────────────────────
// These are the two JS files loaded via <script> tags.
// MobileNet's actual weight shards come from storage.googleapis.com at runtime
// and are caught dynamically in the fetch handler below.
const CDN_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js',
  'https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js',
];

// Domains whose responses we always cache dynamically (model weight shards)
const CACHEABLE_ORIGINS = [
  'storage.googleapis.com',  // MobileNet weight shards
  'cdn.jsdelivr.net',        // TF.js + MobileNet scripts
];

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Broadcast a message to all open clients (tabs) */
function broadcast(msg) {
  self.clients.matchAll().then(clients =>
    clients.forEach(c => c.postMessage(msg))
  );
}

/** Cache a response clone without blocking the caller */
function cacheInBackground(cacheName, request, response) {
  const clone = response.clone();
  caches.open(cacheName).then(cache => cache.put(request, clone));
}

// ── Install ───────────────────────────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      // 1. Cache local app files — must succeed or install fails
      const appCache = await caches.open(CACHE_NAME);
      await appCache.addAll(PRECACHE_ASSETS);
      console.log('[SW] Local assets cached');

      // 2. Cache CDN scripts — best-effort, don't block install on failure
      try {
        const cdnCache = await caches.open(CDN_CACHE_NAME);
        await cdnCache.addAll(CDN_SCRIPTS);
        console.log('[SW] CDN scripts cached');
      } catch (err) {
        // CDN unreachable — will be cached on first fetch instead
        console.warn('[SW] CDN pre-cache failed (will cache on first use):', err.message);
      }

      // 3. skipWaiting AFTER caching — ensures new SW only takes over
      //    once it has everything ready
      await self.skipWaiting();
    })()
  );
});

// ── Activate ──────────────────────────────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      // Delete any caches from previous versions
      const validCaches = [CACHE_NAME, CDN_CACHE_NAME];
      const allKeys = await caches.keys();
      await Promise.all(
        allKeys
          .filter(k => !validCaches.includes(k))
          .map(k => {
            console.log('[SW] Removing old cache:', k);
            return caches.delete(k);
          })
      );
      // Immediately control all open tabs
      await self.clients.claim();
      broadcast({ type: 'SW_ACTIVATED' });
    })()
  );
});

// ── Fetch ─────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const url = event.request.url;

  // Skip non-GET requests (POST etc.) — can't cache these
  if (event.request.method !== 'GET') return;

  // Skip browser-extension requests
  if (url.startsWith('chrome-extension://') || url.startsWith('moz-extension://')) return;

  const isLocal     = url.startsWith(self.location.origin);
  const isCacheable = CACHEABLE_ORIGINS.some(origin => url.includes(origin));

  if (isLocal) {
    // ── Local files: cache-first ─────────────────────────────────────────────
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        // Not in cache yet — fetch, cache, return
        return fetch(event.request).then(res => {
          if (res.ok) cacheInBackground(CACHE_NAME, event.request, res);
          return res;
        }).catch(() => {
          console.warn('[SW] Local fetch failed, no cache:', url);
        });
      })
    );

  } else if (isCacheable) {
    // ── External ML assets: cache-first, cache on miss ───────────────────────
    // This catches both the CDN scripts AND the model weight shards
    // that TF.js fetches dynamically from storage.googleapis.com
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) {
          return cached;
        }
        // Cache miss — fetch from network and store for next time
        return fetch(event.request).then(res => {
          if (res.ok) {
            cacheInBackground(CDN_CACHE_NAME, event.request, res);
            // Notify the app that a new asset was cached
            broadcast({ type: 'ASSET_CACHED', url });
          }
          return res;
        }).catch(() => {
          console.warn('[SW] ML asset fetch failed, no cache:', url);
        });
      })
    );

  }
  // Anything else (Google Fonts, favicon): let browser handle normally
});

// ── Message handler ───────────────────────────────────────────────────────────
// app.js can send messages to trigger SW actions
self.addEventListener('message', event => {
  if (event.data?.type === 'GET_CACHE_STATUS') {
    Promise.all([
      caches.open(CACHE_NAME).then(c => c.keys()),
      caches.open(CDN_CACHE_NAME).then(c => c.keys()),
    ]).then(([appKeys, cdnKeys]) => {
      event.source.postMessage({
        type: 'CACHE_STATUS',
        appFiles: appKeys.length,
        cdnFiles: cdnKeys.length,
      });
    });
  }
});
