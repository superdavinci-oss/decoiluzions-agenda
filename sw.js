// Guarda la app en el móvil para que abra sin internet.
// Al publicar cambios hay que subir VERSION: así los móviles reciben la nueva.
const VERSION = 'v3';
const CACHE = `decoiluzions-${VERSION}`;
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/model.js', 'js/quote.js', 'js/gift.js', 'js/db.js', 'js/sync.js', 'js/config.js', 'vendor/firebase.js', 'fonts/nunito.woff2', 'fonts/parisienne.woff2', 'icons/icon.svg', 'icons/logo.jpg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('decoiluzions-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
