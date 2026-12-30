const CACHE = '__CACHE__';
const FILES = __FILES__;
const RUNTIME = 'everworn-runtime-1';
const KEEP = [CACHE, RUNTIME, 'everworn-model-1'];

async function install() {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES);
  await self.skipWaiting();
}

async function activate() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => !KEEP.includes(name)).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function openPage(request, path) {
  try {
    return await fetch(request);
  } catch {
    return (await caches.match(path, { ignoreSearch: true })) ?? caches.match('/');
  }
}

async function keepRuntime(request) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

const cacheFirst = async (request) => (await caches.match(request)) ?? fetch(request);

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin || pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') event.respondWith(openPage(request, pathname));
  else if (pathname.startsWith('/models/ort-')) event.respondWith(keepRuntime(request));
  else if (/^\/(_next\/static|samples|icons)\/|^\/cutout\.worker\.js$/.test(pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
