// service-worker.js
// Phase 6 — deterministic caching, reliable offline support

const CACHE_NAME     = 'cropguard-v5';
const CDN_CACHE_NAME = 'cropguard-cdn-v5';

// ── Local app files ───────────────────────────────────────────────────────────
// Models now live under models/<crop>/ so each crop is a self-contained
// bundle (model.json + weight shards + labels.json + treatments.json).
// Precaching both here means both are available offline as soon as the app
// is first installed, at the cost of a bigger initial download (~20MB for
// 2 crops instead of ~10MB for 1). If that download becomes a problem as
// more crops are added, switch to caching a crop's bundle only after the
// farmer selects it in the crop picker (fetch + cache on first selection,
// same cache-first pattern already used below for CDN assets) instead of
// precaching everything up front.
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

  './models/rice/model.json',
  './models/rice/group1-shard1of3.bin',
  './models/rice/group1-shard2of3.bin',
  './models/rice/group1-shard3of3.bin',
  './models/rice/labels.json',
  './models/rice/treatments.json',

  './models/cassava/model.json',
  './models/cassava/group1-shard1of3.bin',
  './models/cassava/group1-shard2of3.bin',
  './models/cassava/group1-shard3of3.bin',
  './models/cassava/labels.json',
  './models/cassava/treatments.json',
];

// ── CDN scripts (pinned versions) ─────────────────────────────────────────────
// This must match the <script> tag(s) actually loaded in index.html, or the
// precached file is useless — the app will request a different URL at
// runtime and the service worker will just cache-miss and re-fetch it anyway.
// NOTE: the app uses its own custom-trained graph model (see models/model.json),
// not the pretrained @tensorflow-models/mobilenet classifier, so that script
// is intentionally not loaded or cached.
const CDN_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.15.0/dist/tf.min.js',
];

// Domains whose responses we always cache dynamically.
// Your model weights are served locally from ./models/ (already in
// PRECACHE_ASSETS above), so storage.googleapis.com isn't needed unless
// you later load a hosted/pretrained TF Hub model from there.
const CACHEABLE_ORIGINS = [
  'cdn.jsdelivr.net',        // TF.js script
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