// Service Worker do LCA Stage. Versão e lista do shell são injetadas no build (vite.config.ts).
const VERSION = '__VERSION__';
const SHELL = `shell-${VERSION}`;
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
  // manifest.json e .ogg: o carregador cuida do cache e do modo offline (IndexedDB)
  if (url.pathname.endsWith('manifest.json')) return;
  // navegação: cache primeiro (abre na hora mesmo com Wi-Fi ruim); o shell é versionado pelo próprio SW
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('./index.html', { ignoreVary: true })
      .then((r) => r ?? fetch(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)));
});
