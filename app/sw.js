// Zet alle bestanden klaar zodat Tops zonder internet werkt. Verhoog VERSIE bij elke aanpassing.
const VERSIE = 'tops-14';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'fonts/archivo.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'img/vilt.png', 'img/dartbord.webp', 'img/stralen.svg', 'img/ring.webp',
  'js/app.js', 'js/opslag.js', 'js/account/account.js', 'js/account/bewaren.js', 'js/account/gedeeld.js', 'js/account/online.js', 'js/account/qr.js',
  'js/schermen/start.js', 'js/schermen/account.js', 'js/schermen/spelregels.js', 'js/schermen/spelers.js', 'js/schermen/potje.js', 'js/schermen/potje-beeld.js', 'js/schermen/ring.js', 'js/schermen/halo-wifi.js', 'js/schermen/uitdagen.js', 'js/schermen/uitslag.js', 'js/schermen/terugkijken.js', 'js/schermen/cijfers.js', 'js/schermen/statistieken.js', 'js/schermen/instellingen.js', 'js/schermen/camera-instellen.js',
  'js/onderdelen/scherm.js', 'js/onderdelen/beweging.js', 'js/onderdelen/bord-kiezen.js', 'js/onderdelen/caller.js', 'js/onderdelen/carrousel.js', 'js/onderdelen/dartbord.js', 'js/onderdelen/engels.js', 'js/onderdelen/geluid.js', 'js/onderdelen/halo-bluetooth.js', 'js/onderdelen/installeren.js', 'js/onderdelen/logo-iconen.js', 'js/onderdelen/opstart.js', 'js/onderdelen/taal.js',
  'js/spel/bord.js', 'js/spel/regels.js',
  'js/herkenning/camera.js', 'js/herkenning/ring.js', 'js/herkenning/demo-bord.js', 'js/herkenning/geometrie.js', 'js/herkenning/bord-zoeken.js', 'js/herkenning/bord-zoeken-worker.js', 'js/herkenning/bord-stand.js', 'js/herkenning/lens.js', 'js/herkenning/pijlen-volgen.js', 'js/herkenning/netwerk.js', 'js/herkenning/gewichten.js', 'js/herkenning/gpu.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSIE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('tops-') && n !== VERSIE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'nu') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/stem/')) return; // de caller bewaart js/onderdelen/caller.js zelf
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
