/* ChessMaster Study Service Worker v2 — scope-relative offline-first caching (GitHub Pages & localhost safe) */
const CACHE_NAME = 'chessmaster-study-v6';

const resolveInScope = (relativePath) => new URL(relativePath, self.registration.scope).href;

const APP_SHELL_RELATIVE = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
];

const isDevHost = () => {
  const host = self.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_RELATIVE.map(resolveInScope)))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  if (
    url.pathname.includes('/@') ||
    url.pathname.includes('/__vite') ||
    url.pathname.includes('/node_modules/.vite') ||
    url.pathname.includes('hot-update') ||
    url.searchParams.has('t') ||
    url.searchParams.has('import')
  ) {
    return;
  }

  if (isDevHost() && (url.pathname.includes('/src/') || request.destination === 'script')) {
    return;
  }

  const indexKey = resolveInScope('./index.html');
  const rootKey = resolveInScope('./');

  // Navigation requests: network-first, falling back to cached app shell when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(indexKey, copy));
          }
          return response;
        })
        .catch(() => caches.match(indexKey).then((cached) => cached || caches.match(rootKey)))
    );
    return;
  }

  // Same-origin static assets: stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
