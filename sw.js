/* Taller IMIS — Service Worker
 * Estrategia:
 *  - La página (HTML): primero internet, con 4 s de espera; sin señal, la guardada.
 *  - Iconos y demás same-origin: stale-while-revalidate.
 *  - CDN externos (jsdelivr/cdnjs): cache-first.
 *  - Supabase API: nunca cachear (datos siempre en vivo).
 *  - Update flow: SW nuevo queda en "waiting" hasta que el cliente lo libera
 *    via postMessage SKIP_WAITING (botón "Actualizar" del banner).
 */
const CACHE_VERSION = 'v20261224-105707';
const CACHE_NAME = `taller-imis-${CACHE_VERSION}`;
// La página es obligatoria: si no se pudo guardar, la instalación FALLA y se
// queda sirviendo la versión anterior (antes se instalaba a medias y al
// activarse borraba la copia que sí servía sin señal).
const PRECACHE_OBLIGATORIO = [
  './',
  'produccion.html',
];
const PRECACHE_URLS = [
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // cache:'reload' = traer de internet, no de la memoria del navegador
      // (si no, la versión nueva podría guardar la página vieja).
      try {
        await cache.addAll(PRECACHE_OBLIGATORIO.map((u) => new Request(u, { cache: 'reload' })));
      } catch (err) {
        await caches.delete(CACHE_NAME);   // no dejar una copia a medias
        throw err;
      }
      // Los iconos son opcionales: si uno falla, no se rompe la instalación.
      await Promise.all(PRECACHE_URLS.map((u) =>
        cache.add(new Request(u, { cache: 'reload' })).catch((err) => console.warn('[SW] sin guardar', u, err))));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('taller-imis-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch { return; }

  // Supabase: nunca cachear (auth, rest, realtime, storage)
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) {
    return;
  }

  // CDN externos: cache-first con fallback a red
  if (
    url.hostname.endsWith('jsdelivr.net') ||
    url.hostname.endsWith('cdnjs.cloudflare.com') ||
    url.hostname.endsWith('unpkg.com')
  ) {
    event.respondWith(cacheFirst(req));
    return;
  }

  // Same-origin: la página sale de lo guardado en el aparato (abre al
  // instante, sin esperar a internet). La versión nueva llega con el sw.js
  // nuevo, que la deja guardada; la app avisa «Hay una nueva versión» y al
  // tocar «Actualizar» se recarga con ella. Lo demás (iconos), guardado primero.
  if (url.origin === self.location.origin) {
    const esPagina = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
    event.respondWith(esPagina ? guardadaPrimero(req) : staleWhileRevalidate(req));
  }
});

async function guardadaPrimero(req) {
  const cache = await caches.open(CACHE_NAME);
  const guardada = (await cache.match(req, { ignoreSearch: true })) || (await cache.match('produccion.html'));
  if (guardada) return guardada;
  try {
    const res = await fetch(req.url, { cache: 'no-cache' });
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (err) {
    return Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
      cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    return cached || Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  const networkPromise = fetch(req)
    .then((res) => {
      if (res && res.ok && res.type === 'basic') {
        cache.put(req, res.clone());
      }
      return res;
    })
    .catch(() => cached);
  return cached || networkPromise;
}
