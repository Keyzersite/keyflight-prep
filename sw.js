// Service worker : l'application s'ouvre même sans réseau (la météo, elle, demande une connexion)
const CACHE = 'kf-v28';
const SHELL = ['./', 'index.html', 'css/app.css', 'css/ui.css', 'js/data.js', 'js/calc.js', 'js/meteo.js', 'js/app.js', 'js/perf.js', 'js/airspace.js', 'js/notam.js', 'js/extras.js', 'js/vol.js', 'js/plus.js', 'js/lognav.js', 'js/memo.js', 'js/modules.js', 'js/notes.js', 'js/quiz.js', 'js/tour.js', 'js/sync.js', 'js/rtba.js', 'js/vfrpts.js', 'js/vac.js', 'js/soleil.js', 'js/traffic.js', 'js/debrief.js', 'js/carbu.js', 'js/secours.js', 'js/minimums.js', 'js/terrain.js', 'js/anticip.js', 'js/navplus.js', 'js/schema.js', 'js/accm.js', 'js/ui.js',
  'data/aerodromes.json', 'icons/icon.svg', 'manifest.webmanifest',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/')) return;
  if (u.origin !== location.origin && u.host !== 'cdnjs.cloudflare.com') return; // tuiles externes : pas de cache
  if (u.pathname.includes('/tiles/')) { // tuiles SIA : réseau d'abord (jamais d'édition périmée), copie hors ligne en secours
    e.respondWith(caches.open('kf-tiles').then(c => fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
      .catch(() => c.match(e.request).then(hit => hit || Response.error()))));
    return;
  }
  // réseau d'abord (toujours la dernière version), cache en secours hors ligne
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
