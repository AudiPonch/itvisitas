// Service worker: permite abrir la app sin señal.
// - La página (index.html) se pide primero a internet: así cada publicación nueva se ve de inmediato.
//   Si no hay señal, se usa la copia guardada.
// - Los archivos de assets/ llevan su versión en el nombre, por eso se sirven desde la caché.
// En la versión con backend se agregará la cola de sincronización.
const CACHE = 'visitas-v0.10';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html'])));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const guardar = (req, res) => {
  if (res.ok && new URL(req.url).origin === self.location.origin) {
    const copia = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copia));
  }
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const esPagina = req.mode === 'navigate' || req.destination === 'document';
  e.respondWith(
    esPagina
      ? fetch(req).then((res) => guardar(req, res)).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
      : caches.match(req).then((r) => r || fetch(req).then((res) => guardar(req, res))),
  );
});
