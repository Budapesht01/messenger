const CACHE = 'mesht-v17-communities';
const ASSETS = [
  '/',
  '/index.html',
  '/bureau-banners.js?v=community17',
  '/marks-catalog.js?v=community17',
  '/mesht-emblems.css?v=community17',
  '/mesht-groups.css?v=community17',
  '/mesht-groups.js?v=community17',
  '/mesht-channels.css?v=community17',
  '/mesht-channels.js?v=community17',
  '/mesht-edition.css?v=1',
  '/mesht-edition-studio.css?v=1',
  '/edition-mark.svg',
  ...[72,96,128,144,152,192,384,512].map(size => `/icons/icon-${size}x${size}.png`),
  '/style.css?v=signal1',
  '/signal.css?v=signal1',
  '/script.js?v=community17',
  '/room-session.js?v=2',
  '/room-scene.js?v=edition16',
  '/room-scene.css?v=1',
  '/room.js?v=edition16',
  '/room.css?v=edition16',
  '/mesht-mobile.css?v=2',
  '/mesht-settings.css?v=1',
  '/banner-gallery.css?v=community17',
  '/banner-plates-index.js?v=1',
  '/banner-gallery.js?v=community17',
  '/mesht-dialogs.js?v=1',
  '/mesht-preferences.js?v=edition16',
  '/mesht-mobile.js?v=community17',
  '/portrait-plates.js?v=2',
  '/portrait-studio.js?v=community17',
  '/portrait-studio.css?v=community17',
  '/account-sessions.js?v=1',
  '/account-sessions.css?v=1',
  '/dm-notices.css?v=1',
  '/mesht-flows.css?v=1',
  '/paper-themes.js?v=edition16',
  '/paper-picker.css?v=paper1',
  '/astra-paper.css?v=paper2',
  '/chat-atlas.css?v=edition16',
  '/chat-atlas.js?v=edition16',
  ...['paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'].flatMap(id => ['svg','webp'].map(ext => '/wallpapers/' + id + '.' + ext)),
  '/manifest.json',
  '/editions/paper.webp',
  ...['paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'].map(id => '/editions/' + id + '.svg'),
  ...['paper','manuscript','archive','cyanotype','binding'].map(edition => '/plates/' + edition + '.svg'),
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

// Cache only known, public static resources. API, uploads, polling and private URLs never enter the cache.
const LAZY_ART = ['manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'].map(id => '/editions/' + id + '.webp');
const BUREAU_SHEETS = [1,2,3,4].map(n => '/banner-plates/bureau-0' + n + '.webp');
const CACHEABLE_ASSETS = [...ASSETS, ...LAZY_ART, ...BUREAU_SHEETS];
const PUBLIC_PATHS = new Set(CACHEABLE_ASSETS.map(path => path.split('?')[0]));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !PUBLIC_PATHS.has(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok && !res.redirected && !url.searchParams.has('token')) {
        // Precache names are canonical. Never persist arbitrary URL parameters.
        if (CACHEABLE_ASSETS.includes(url.pathname + url.search)) await cache.put(e.request, res.clone()).catch(() => {});
      }
      return res;
    } catch (error) {
      const cached = await cache.match(e.request) || (e.request.mode === 'navigate' && await cache.match('/index.html'));
      if (!cached) throw error;
      return cached;
    }
  })());
});
