// Keeps the whole app on the device, so it opens without a connection.
// The publishing workflow puts the commit in place of __BUILD__: every
// published change is a new cache, and no page mixes files of two versions.

const PREFIX = 'sportsdietproject-';
const CACHE = `${PREFIX}__BUILD__`;
const FILES = [
  './',
  'css/style.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon.svg',
  'icons/maskable-512.png',
  'index.html',
  'js/backup.js',
  'js/config.js',
  'js/dates.js',
  'js/db.js',
  'js/i18n.js',
  'js/main.js',
  'js/numbers.js',
  'js/ranges.js',
  'js/records.js',
  'locales/en.js',
  'locales/tr.js',
  'manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  // Other sites of the same account share this origin: only our own caches go.
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data === 'use-new-version') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  const wanted = event.request.mode === 'navigate' ? './' : event.request;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(wanted, { ignoreSearch: true }))
    .then((hit) => hit ?? fetch(event.request)));
});
