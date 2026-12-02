/* Service worker : l'application fonctionne sans réseau après le premier chargement.
   Stratégie « cache d'abord, mise à jour en arrière-plan » pour les fichiers de l'app ;
   les appels à l'API (Google Apps Script) passent toujours par le réseau. */
const CACHE = 'noel-sous-les-tropiques-v3';
const FICHIERS = ['./', './index.html', './scanner-core.js', './jsQR.js', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(cles => Promise.all(cles.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const enCache = await cache.match(e.request, { ignoreSearch: true });
    const reseau = fetch(e.request).then(rep => { if (rep && rep.ok) cache.put(e.request, rep.clone()); return rep; }).catch(() => null);
    return enCache || (await reseau) || new Response('Hors ligne', { status: 503 });
  }));
});
