/* Работа без интернета: сразу отдаём сохранённую копию,
   а свежую подкачиваем на следующий раз. */
const CACHE = 'polnyi-nabor-11';
const FILES = [
  './', 'index.html', 'style.css', 'logic.js', 'app.js',
  'pdf.js', 'report.js',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(k => k.startsWith('polnyi-nabor-') && k !== CACHE)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const done = caches.open(CACHE).then(async cache => {
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(async res => {
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    });
    if (saved) {
      e.waitUntil(fresh.catch(() => {}));
      return saved;
    }
    return fresh;
  });
  e.respondWith(done);
});
