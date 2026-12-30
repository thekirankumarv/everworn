const CACHE = '__CACHE__';
const FILES = __FILES__;
const RUNTIME = 'everworn-runtime-1';
const KEEP = [CACHE, RUNTIME, 'everworn-model-1'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname, { ignoreSearch: true })) ?? caches.match('/')));
    return;
  }
  if (url.pathname.startsWith('/models/ort-')) {
    e.respondWith(
      caches.open(RUNTIME).then(async (c) => {
        const hit = await c.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) await c.put(request, res.clone());
        return res;
      }),
    );
    return;
  }
  if (/^\/(_next\/static|samples|icons)\/|^\/cutout\.worker\.js$/.test(url.pathname)) e.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});
