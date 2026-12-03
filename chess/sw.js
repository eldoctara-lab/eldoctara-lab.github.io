/* شطرنج الدوك — offline cache for the web build */
var CACHE = 'sharng-pwa-v1';
var CORE = ['./index.html', './manifest.webmanifest'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin) return; // firebase/github/brokers: straight to network
  var isMedia = /\/(tex|hdri|music|img|icons|js)\//.test(u.pathname) || /index\.html$/.test(u.pathname) || /manifest\.webmanifest$/.test(u.pathname);
  if (!isMedia) return;
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      var net = fetch(e.request).then(function (res) {
        if (res && res.ok) { var cl = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, cl); }); }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
