const CACHE_NAME = 'hollow-purple-pwa-v10';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=10',
  './manifest.webmanifest',
  './icon.svg',
  './js/audio.js?v=10',
  './js/gesture.js?v=10',
  './js/shader.js?v=10',
  './js/vfx.js?v=10',
  './js/tracker.js?v=10',
  './js/app.js?v=10',
  './assets/sfx/blue_summon.mp3?v=6',
  './assets/sfx/blue_loop.mp3?v=6',
  './assets/sfx/red_summon.mp3?v=6',
  './assets/sfx/red_loop.mp3?v=6',
  './assets/sfx/converge_riser.mp3?v=6',
  './assets/sfx/purple_launch.mp3?v=6',
  './assets/sfx/purple_detonate.mp3?v=6'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Network-first so online phones ALWAYS get the latest VFX & SFX immediately
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
