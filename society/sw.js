// Keeps the launcher shell (this page and the icons) available offline, so
// the home-screen icon always opens to the Society splash and an offline
// message instead of a browser error. The portal itself is never cached.
const CACHE = 'epf-society-app-v8';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'icons/icon-maskable-192.png'
];

// A receipt shared from another app (Android "Share" → ಸಹಕಾರಿ, share_target in
// the manifest). It stays only on this phone, for at most 30 minutes, until the
// portal has taken it (index.html hands it over).
const SHARED = 'epf-shared-society';

function takeShared(request) {
  return request.formData().then(function (form) {
    const file = form.get('receipt');
    if (!file || typeof file === 'string' || !file.size) return null;
    return caches.open(SHARED).then(function (cache) {
      return cache.put('shared-receipt', new Response(file, { headers: { 'Content-Type': file.type || 'image/jpeg', 'X-Name': encodeURIComponent(file.name || 'receipt'), 'X-At': String(Date.now()) } }));
    });
  }).catch(function () {}).then(function () { return Response.redirect('./?launch=1&shared=1', 303); });
}

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== CACHE && key.indexOf('epf-society-app-') === 0; }).map(function (key) { return caches.delete(key); }));
  }));
  self.clients.claim();
});

// Same-origin requests only (the launcher's own files): network first, so
// updates arrive at once, with the cached copy when offline.
self.addEventListener('fetch', function (event) {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.href === new URL('share', self.registration.scope).href) { event.respondWith(takeShared(event.request)); return; }
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request).then(function (response) {
      const copy = response.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      return response;
    }).catch(function () {
      return caches.match(event.request).then(function (hit) { return hit || caches.match('index.html'); });
    })
  );
});
