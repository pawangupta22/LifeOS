/* ═══════════════════════════════════════════
   LifeOS — Service Worker
   Offline-first caching strategy
   ═══════════════════════════════════════════ */

const CACHE_NAME = 'lifeos-v2.1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
];

const CDN_ASSETS = [
  'https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;1,9..40,300&display=swap',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
];

// ── INSTALL ──────────────────────────────────
self.addEventListener('install', event => {
  console.log('[SW] Installing LifeOS v2...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      // Cache static assets
      return cache.addAll(STATIC_ASSETS).then(() => {
        // Cache CDN assets (best-effort, non-blocking)
        return Promise.allSettled(
          CDN_ASSETS.map(url =>
            fetch(url, { mode: 'no-cors' })
              .then(res => cache.put(url, res))
              .catch(() => console.log('[SW] CDN cache miss:', url))
          )
        );
      });
    }).then(() => {
      console.log('[SW] Installation complete');
      return self.skipWaiting();
    })
  );
});

// ── ACTIVATE ──────────────────────────────────
self.addEventListener('activate', event => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => { console.log('[SW] Removing old cache:', key); return caches.delete(key); })
      )
    ).then(() => self.clients.claim())
  );
});

// ── FETCH ─────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip chrome-extension and other protocols
  if (!url.protocol.startsWith('http')) return;

  // Strategy: Cache First for static/CDN, Network First for navigation
  if (request.mode === 'navigate') {
    // Network first for HTML navigation
    event.respondWith(
      fetch(request)
        .then(res => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(request, clone));
          return res;
        })
        .catch(() => caches.match('./index.html') || caches.match(request))
    );
    return;
  }

  // Cache first for everything else
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(res => {
        if (!res || res.status !== 200 || (res.type !== 'basic' && res.type !== 'opaque')) {
          return res;
        }
        const clone = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(request, clone));
        return res;
      }).catch(() => {
        // Return offline fallback for HTML
        if (request.headers.get('accept') && request.headers.get('accept').includes('text/html')) {
          return caches.match('./index.html');
        }
      });
    })
  );
});

// ── BACKGROUND SYNC ───────────────────────────
self.addEventListener('sync', event => {
  if (event.tag === 'sync-data') {
    console.log('[SW] Background sync triggered');
    // Could sync with remote API if added later
  }
});

// ── PUSH NOTIFICATIONS (skeleton) ────────────
self.addEventListener('push', event => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'LifeOS Reminder';
  const options = {
    body: data.body || "Time to check your daily goals! ⚡",
    icon: './icon-192.png',
    badge: './icon-192.png',
    vibrate: [100, 50, 100],
    data: { url: './' },
    actions: [
      { action: 'open',    title: 'Open App' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'open' || !event.action) {
    event.waitUntil(clients.openWindow('./'));
  }
});

console.log('[SW] LifeOS service worker loaded ⚡');
