const CACHE = 'mesht-v4-signal';
const ASSETS = [
  '/',
  '/index.html',
  '/style.css?v=signal1',
  '/signal.css?v=signal1',
  '/script.js?v=signal1',
  '/mesht.svg',
  '/wordmark.svg',
  '/fonts/manrope-cyrillic-wght-normal.woff2',
  '/fonts/manrope-latin-wght-normal.woff2',
  '/logo.png',
  '/socket.io/socket.io.js'
];

// Установка — кешируем статику
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

// Активация — удаляем старый кеш
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('mesht-') && k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fetch — отдаём из кеша, API всегда через сеть
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // API и socket — всегда сеть
  if (url.origin !== self.location.origin || e.request.method !== 'GET' || url.pathname === '/healthz' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/') || url.pathname.startsWith('/uploads/')) {
    return;
  }

  // Статика — сначала сеть, при ошибке кеш
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
