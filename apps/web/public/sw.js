/* Service worker Signal'eo — PWA + notifications push */
const CACHE = 'signaleo-shell-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

/** Navigation : réseau d’abord, sinon coquille en cache (mode dégradé). */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match('/') || caches.match(req)),
    );
    return;
  }
});

self.addEventListener('push', (event) => {
  let data = { title: "Signal'eo", body: 'Nouvelle mise à jour', url: '/parent', tag: 'signaleo' };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    /* payload texte */
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Signal'eo", {
      body: data.body || '',
      tag: data.tag || 'signaleo',
      data: { url: data.url || '/parent' },
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      renotify: true,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          client.navigate?.(url);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    }),
  );
});
