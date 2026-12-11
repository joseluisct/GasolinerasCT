/* Manifest version: 9iDDIxOp */
// Caution! Be sure you understand the caveats before publishing an application with
// offline support. See https://aka.ms/blazor-offline-considerations

self.importScripts('./service-worker-assets.js');
self.addEventListener('install', event => event.waitUntil(onInstall(event)));
self.addEventListener('activate', event => event.waitUntil(onActivate(event)));
self.addEventListener('fetch', event => event.respondWith(onFetch(event)));

const cacheNamePrefix = 'offline-cache-';
const cacheName = `${cacheNamePrefix}${self.assetsManifest.version}`;
const offlineAssetsInclude = [ /\.dll$/, /\.pdb$/, /\.wasm/, /\.html/, /\.js$/, /\.json$/, /\.css$/, /\.woff$/, /\.png$/, /\.jpe?g$/, /\.gif$/, /\.ico$/, /\.blat$/, /\.dat$/ ];
const offlineAssetsExclude = [ /^service-worker\.js$/ ];

async function onInstall(event) {
    console.info('Service worker: Install');

    // Activa la nueva versión en cuanto termina de instalarse, sin esperar a que
    // se cierren todas las pestañas antiguas.
    await self.skipWaiting();

    // Fetch and cache all matching items from the assets manifest
    const assetsRequests = self.assetsManifest.assets
        .filter(asset => offlineAssetsInclude.some(pattern => pattern.test(asset.url)))
        .filter(asset => !offlineAssetsExclude.some(pattern => pattern.test(asset.url)))
        .map(asset => new Request(asset.url, { cache: 'no-cache' }));
    await caches.open(cacheName).then(cache => cache.addAll(assetsRequests));
}

async function onActivate(event) {
    console.info('Service worker: Activate');

    // Toma el control de las pestañas abiertas con la versión nueva.
    await self.clients.claim();

    // Delete unused caches
    const cacheKeys = await caches.keys();
    await Promise.all(cacheKeys
        .filter(key => key.startsWith(cacheNamePrefix) && key !== cacheName)
        .map(key => caches.delete(key)));
}

async function onFetch(event) {
    if (event.request.method !== 'GET') {
        return fetch(event.request);
    }

    const cache = await caches.open(cacheName);

    // Las navegaciones (index.html) se piden siempre a la red primero: así una
    // publicación nueva se ve al instante y no se queda servida la versión
    // antigua desde la caché. Si no hay red, se usa la copia guardada.
    if (event.request.mode === 'navigate') {
        try {
            const fresh = await fetch(event.request, { cache: 'no-cache' });
            if (fresh && fresh.ok) {
                cache.put('index.html', fresh.clone()).catch(() => {});
            }
            return fresh;
        } catch {
            const cached = await cache.match('index.html');
            if (cached) {
                return cached;
            }
            throw new Error('Sin red y sin copia de index.html en caché');
        }
    }

    const cachedResponse = await cache.match(event.request);
    return cachedResponse || fetch(event.request);
}
