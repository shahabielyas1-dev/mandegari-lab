const CACHE = 'mandegari-shell-v14';
const SHELL = [
  './', './index.html', './setup.html', './config.js', './manifest.webmanifest',
  './assets/app.css?v=14', './assets/print.css?v=14', './assets/app.js?v=14',
  './assets/jalali.js?v=14', './assets/print.js?v=14', './assets/alis-logo.png', './assets/mandegari-logo.png?v=14',
  './assets/BNazanin.ttf', './assets/BNazaninBold.ttf', './assets/Vazirmatn-Medium.ttf', './assets/Vazirmatn-SemiBold.ttf',
  './icon-192.png?v=14', './icon-512.png?v=14', './icon-maskable-192.png?v=14', './icon-maskable-512.png?v=14'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => Promise.allSettled(SHELL.map(path => cache.add(new URL(path, self.registration.scope).href))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('mandegari-shell-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(request, { cache: 'reload' });
      if (fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    } catch {
      return (await cache.match(request, { ignoreSearch: true }))
        || (request.mode === 'navigate' ? await cache.match(new URL('./index.html', self.registration.scope).href) : Response.error());
    }
  })());
});
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { /* اعلان عمومی */ }
  const title = payload.title || 'فرم‌های ماندگاری | سررسید تست امروز';
  const body = payload.body || 'امروز تست ماندگاری سررسید شده است. برای مشاهده وارد برنامه شوید.';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: new URL('./icon-192.png', self.registration.scope).href,
    badge: new URL('./icon-192.png', self.registration.scope).href,
    tag: payload.tag || 'mandegari-due',
    renotify: false,
    dir: 'rtl',
    lang: 'fa',
    data: { url: new URL('./', self.registration.scope).href }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = event.notification.data?.url || new URL('./', self.registration.scope).href;
    const clientsList = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if (client.url.startsWith(self.registration.scope)) return client.focus();
    }
    return clients.openWindow(url);
  })());
});
