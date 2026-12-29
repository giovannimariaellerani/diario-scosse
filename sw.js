// Funziona senza rete: usa la copia salvata, che si rinnova quando cambia il numero di versione.
const C = 'diario-scosse-2', F = ['./', 'app.css', 'app.js', 'model.js', 'store.js', 'sync.js', 'report.js', 'config.js', 'vendor/jspdf.umd.min.js', 'atkinson.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-mask.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('diario-scosse-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(C).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, {ignoreSearch: true})).then(r => r || fetch(e.request)));
});
