// Keeps the app and the timetable usable without reception. Live information is never cached.
const CACHE = 'train-delay-1';
// ignoreVary: some hosts answer "Vary: Origin", which would otherwise hide the saved copy.
const saved = request => caches.match(request, { ignoreSearch: true, ignoreVary: true });
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    // The page names its own script and style files, so the very first visit is enough to work offline.
    const html = await (await fetch('./')).text();
    const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(m => m[1]);
    await (await caches.open(CACHE)).addAll(['./', './schedule.json', ...assets]);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fromNetwork = () => fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  });
  // Files under /assets/ have a hash in their name and never change; everything else prefers the network.
  e.respondWith(url.pathname.includes('/assets/')
    ? saved(e.request).then(hit => hit || fromNetwork())
    : fromNetwork().catch(() => saved(e.request).then(hit => hit || saved('./'))));
});
