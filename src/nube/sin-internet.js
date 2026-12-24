// Permite abrir la versión web sin internet. vite.config.js completa la versión y la lista de archivos.
// Solo guarda la app: las respuestas del servidor (/api) nunca pasan por aquí.
const VERSION = '__VERSION__';
const ARCHIVOS = /* __ARCHIVOS__ */ [];
const CAJA = `romaapp-web-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CAJA).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((claves) => Promise.all(claves.filter((k) => k.startsWith('romaapp-web-') && k !== CAJA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

/** La página se pide primero al servidor para abrir siempre la última versión. */
async function pagina(peticion) {
  try {
    const r = await fetch(peticion, { signal: AbortSignal.timeout(5000) });
    // Una red con página de acceso responde otra cosa: ahí también sirve la guardada.
    if (r.ok && !r.redirected && r.headers.get('content-type')?.includes('text/html')) return r;
  } catch { /* sin internet */ }
  return await caches.match('/', { cacheName: CAJA }) ?? fetch(peticion);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') { e.respondWith(pagina(e.request)); return; }
  e.respondWith(caches.match(e.request, { cacheName: CAJA }).then((r) => r ?? fetch(e.request)));
});
