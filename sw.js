// EduShop Cambodia - Service Worker (Offline Support & PWA Cache)
const CACHE_NAME = 'edushop-pwa-v15';

const STATIC_ASSETS = [
  './',
  './index.html',
  './user.html',
  './admin.html',
  './style.css',
  './app.js',
  './admin.js',
  './qrcode.min.js',
  './manifest.json',
  './manifest-admin.json',
  './icon-192.png',
  './icon-512.png',
  './aba_khqr.jpg',
  './acleda_khqr.jpg',
  './cert_kbach_border.png',
  './cert_moeys_emblem.png'
];

// 1. Install Event: Cache Core Assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('EduShop SW pre-cache partial warning:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// 2. Activate Event: Clean up outdated caches & claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Event: Smart Cache Strategy (Network-first for HTML, Cache-first for static)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Bypass non-GET requests, local sync API, and external API requests (e.g. Telegram Bot API)
  if (req.method !== 'GET' || url.pathname.startsWith('/api/') || url.hostname.includes('api.telegram.org')) {
    return;
  }

  // Network-First for HTML, JS, and CSS so updates apply immediately on refresh
  const isCodeAsset = url.pathname.endsWith('.js') || url.pathname.endsWith('.css');
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html') || isCodeAsset) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(() => {
          return caches.match(req).then((cached) => cached || caches.match('./index.html'));
        })
    );
    return;
  }

  // Cache-First for static assets (images, css, js, icons)
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        // Fetch in background to revalidate cache
        fetch(req).then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(req, networkRes));
          }
        }).catch(() => {});
        return cached;
      }
      return fetch(req).then((networkRes) => {
        if (networkRes && networkRes.status === 200 && url.origin === self.location.origin) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      });
    }).catch(() => {
      // Offline fallback
      return caches.match('./index.html');
    })
  );
});
