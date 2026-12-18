/* Freq service worker: makes the app SHELL work offline. It never caches /api (music, lyrics and library data stay live,
   and signed preview URLs expire), and never touches audio. Bump VERSION to invalidate old caches. */
const VERSION = 'v1', SHELL = `freq-shell-${VERSION}`, ASSETS = `freq-assets-${VERSION}`;

self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.add('/')).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, ASSETS].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return; // everything else: browser default
  if (req.mode === 'navigate') { // network first so deploys show up; fall back to the cached shell (the SPA router handles the path)
    e.respondWith(fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(SHELL).then((c) => c.put('/', copy)); } return r; }).catch(() => caches.match('/')));
    return;
  }
  if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest)$/.test(url.pathname)) { // hashed build assets: cache first
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(ASSETS).then((c) => c.put(req, copy)); } return r; }) /* clone synchronously: the body is consumed once we return r */));
  }
});
