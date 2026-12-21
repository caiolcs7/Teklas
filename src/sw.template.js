// Service Worker do LCA Stage. Versão e lista do shell são injetadas no build (vite.config.ts).
const VERSION = '__VERSION__';
const SHELL = `shell-${VERSION}`;
const DATA = 'data-v1';
const ASSETS = __ASSETS__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Os .ogg ficam no IndexedDB (sample-loader); aqui não duplicamos.
  if (url.pathname.endsWith('.ogg')) return;
  if (url.pathname.endsWith('manifest.json')) {
    // rede primeiro (nova versão de samples), cache como reserva offline
    e.respondWith(fetch(e.request).then((r) => {
      const copy = r.clone(); caches.open(DATA).then((c) => c.put(url.pathname, copy)); return r;
    }).catch(() => caches.match(url.pathname, { ignoreVary: true })));
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('./index.html', { ignoreSearch: true, ignoreVary: true })
      .then((r) => r ?? caches.match('./', { ignoreVary: true }))));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)));
});
