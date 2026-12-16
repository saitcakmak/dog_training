const CACHE_NAME = 'sa-trainer-v4';
const ASSETS = [
  '/',
  '/index.html',
  '/index.css',
  '/manifest.json',
  '/src/settings.js',
  '/src/timer.js',
  '/src/session.js',
  '/src/sheets.js',
  '/src/chart-view.js',
  '/src/history.js',
  '/src/screens.js',
  '/src/app.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/vendor/chart.umd.min.js',
];

// Install — cache app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// Activate — clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch — Network-first strategy for app assets
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Don't cache Google Apps Script calls or CDN resources
  if (url.hostname !== location.hostname) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Network successful: clone the response and update the cache
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      })
      .catch(() => {
        // Network failed (offline): fallback to cache
        return caches.match(event.request);
      })
  );
});

