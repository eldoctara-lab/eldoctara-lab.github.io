/* حرب الليزر — شغل أوفلاين بعد أول تحميل */
const CACHE = "lw-v16";
const ASSETS = [
  "./", "index.html", "css/style.css?v=16", "manifest.json",
  "vendor/three.1.txt?v=16", "vendor/three.2.txt?v=16", "vendor/three.3.txt?v=16",
  "vendor/qrcodegen.js?v=16", "vendor/jsqr.js?v=16",
  "js/data.js?v=16", "js/audio.js?v=16", "js/engine.js?v=16", "js/play.js?v=16", "js/net.js?v=16", "js/app.js?v=16",
  "icon-192.png", "icon-512.png"
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match("index.html")))
  );
});
