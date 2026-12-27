const CACHE = 'timarts-admin-v2026-12-27-r8';
const SHELL = [
  './',
  './index.html',
  './login.html',
  './orders.html',
  './products.html',
  './coupons.html',
  './reviews.html',
  './newsletter.html',
  './messages.html',
  './offline.html',
  './manifest.webmanifest',
  './assets/css/dashboard.css',
  './assets/css/motion-ui.css',
  './assets/js/theme-init.js',
  './assets/js/supabase-config.js',
  './assets/js/supabase-client.js',
  './assets/js/micro-interactions.js',
  './assets/js/auth.js',
  './assets/js/dashboard.js',
  './assets/js/admin-extra.js',
  './assets/js/pwa.js',
  './assets/favicons/favicon.ico',
  './assets/favicons/favicon-16.png',
  './assets/favicons/favicon-32.png',
  './assets/favicons/favicon-48.png',
  './assets/brand/mark-transparent.png',
  './assets/brand/mark-on-dark.png',
  './assets/brand/logo-512.png',
  './assets/pwa/apple-touch-icon.png',
  './assets/pwa/icon-192.png',
  './assets/pwa/icon-512.png',
  './assets/pwa/maskable-192.png',
  './assets/pwa/maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => (k.startsWith('mbart-admin-') || k.startsWith('timarts-admin-')) && k !== CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

function isSupabase(url) {
  return /\.supabase\.co$/i.test(url.hostname) || /\.supabase\.com$/i.test(url.hostname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (
    isSupabase(url) ||
    url.pathname.includes('/rest/v1/') ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.includes('/realtime/v1/')
  ) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          return (await caches.match(req)) || (await caches.match('./offline.html'));
        }
      })()
    );
    return;
  }

  if (url.origin === self.location.origin) {
    const isCode = /\.(?:js|css|html|webmanifest)$/i.test(url.pathname);
    event.respondWith(
      (async () => {
        if (isCode) {
          try {
            const fresh = await fetch(req);
            if (fresh && fresh.ok) {
              const cache = await caches.open(CACHE);
              cache.put(req, fresh.clone()).catch(() => {});
            }
            return fresh;
          } catch {
            return (await caches.match(req)) || (await caches.match('./offline.html'));
          }
        }
        const cached = await caches.match(req);
        const network = fetch(req)
          .then(async (res) => {
            if (res && res.ok) {
              const cache = await caches.open(CACHE);
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })()
    );
  }
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
