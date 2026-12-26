// Service worker: caches the app shell so tickets open offline on the door.
// Bump VERSION whenever files change so clients pick up the new build.
const VERSION = 'coolit-v3.12.0';
const SHELL = [
  './',
  './css/admin.css',
  './css/app.css',
  './css/glass.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './icons/logo.svg',
  './images/antics-thumb.jpg',
  './images/groove-thumb.jpg',
  './images/moda-thumb.jpg',
  './images/skint-thumb.jpg',
  './images/space-thumb.jpg',
  './images/wlw-thumb.jpg',
  './index.html',
  './js/auth.js',
  './js/charts.js',
  './js/config.js',
  './js/door.js',
  './js/install.js',
  './js/main.js',
  './js/notify.js',
  './js/photos.js',
  './js/qr.js',
  './js/seed.js',
  './js/store.js',
  './js/ui.js',
  './js/vendor/jsQR.js',
  './js/vendor/qrcode.js',
  './js/views/admin/common.js',
  './js/views/get-app.js',
  './js/views/admin/event-detail.js',
  './js/views/admin/events.js',
  './js/views/admin/loyalty.js',
  './js/views/admin/notifications.js',
  './js/views/admin/overview.js',
  './js/views/admin/partners.js',
  './js/views/admin/reps.js',
  './js/views/admin/rota.js',
  './js/views/admin/settings.js',
  './js/views/admin/staff.js',
  './js/views/customer/entry.js',
  './js/views/customer/event.js',
  './js/views/customer/home.js',
  './js/views/customer/offer.js',
  './js/views/customer/profile.js',
  './js/views/customer/rep.js',
  './js/views/customer/rewards.js',
  './js/views/customer/staff-rota.js',
  './js/views/customer/ticket.js',
  './js/views/customer/tickets.js',
  './js/views/login.js',
  './js/views/scanner.js',
  './js/views/welcome.js',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's own HTTP cache so a new version never mixes in old files.
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Never cache the push server's API.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  // Photos rarely change, so use the saved copy first (a new VERSION clears it).
  if (url.pathname.includes('/images/')) {
    event.respondWith(caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const res = await fetch(request, { cache: 'no-cache' });
      if (res.ok) cache.put(request, res.clone());
      return res;
    }));
    return;
  }
  // Network first, so phones always run the latest code when they have signal; the saved copy
  // is only used offline (e.g. a basement door with no signal). Gives up on slow networks after 4s.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const fallback = () => cached || (request.mode === 'navigate' ? cache.match('./index.html') : Response.error());
      try {
        const res = await Promise.race([
          fetch(request, { cache: 'no-cache' }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), cached ? 4000 : 30000)),
        ]);
        if (res.ok) cache.put(request, res.clone());
        return res;
      } catch {
        return fallback();
      }
    }),
  );
});

// A real push from server.mjs. Payload: { id, tag, title, body, url, audience, at }.
self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { title: 'Cool It Events', body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    await self.registration.showNotification(msg.title || 'Cool It Events', {
      body: msg.body || '',
      tag: msg.tag || msg.id,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { url: msg.url || '/', tag: msg.tag || msg.id, message: msg },
    });
    // If the app is open, add it to the in-app inbox straight away.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    wins.forEach((w) => w.postMessage({ type: 'push', message: msg }));
  })());
});

// Tapping a notification opens (or focuses) the app on the right screen.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url = '/', inboxId = null, tag = null, message = null } = event.notification.data || {};
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins[0];
    if (win) {
      await win.focus();
      win.postMessage({ type: 'open-notification', url, inboxId, tag, message });
      return;
    }
    await self.clients.openWindow(new URL(`./#${url}`, self.registration.scope).href);
  })());
});
