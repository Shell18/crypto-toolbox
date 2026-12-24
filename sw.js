// После любого изменения файлов увеличьте номер версии,
// иначе у пользователей останется старая копия из кеша.
const CACHE_PREFIX = 'crypto-toolbox-';
const CACHE_NAME = CACHE_PREFIX + 'v4';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './ciphers.js',
  './converters.js',
  './passwords.js',
  './lib/crypto-js.min.js',
  './lib/noble.min.js',
  './lib/qrcode.min.js',
  './icon.svg',
  './icon-180.png',
  './icon-512.png',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // cache: 'reload' — брать файлы с сервера, а не из HTTP-кеша браузера
      .then((cache) => cache.addAll(ASSETS_TO_CACHE.map((url) => new Request(url, { cache: 'reload' }))))
      // Версии до v4 не умели предлагать обновление, поэтому их заменяем сразу
      .then(() => Promise.all(['v2', 'v3'].map((v) => caches.has(CACHE_PREFIX + v))))
      .then((old) => { if (old.includes(true)) return self.skipWaiting(); })
  );
});

// Новая версия ждёт, пока пользователь нажмёт «Обновить»
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Удаляем только свои старые кеши: домен github.io общий с другими проектами
      .then((names) => Promise.all(names
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_NAME)
      .then((cache) => cache.match(request, { ignoreSearch: true }))
      .then((response) => response || fetch(request))
  );
});
