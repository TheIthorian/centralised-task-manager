import type { PrecacheManifest } from './precache-manifest.js';
import { FetchStrategy, strategyFor } from './strategy.js';

declare const self: ServiceWorkerGlobalScope;
declare const __PRECACHE_MANIFEST__: PrecacheManifest;

const { version, shell, assets } = __PRECACHE_MANIFEST__;
const CACHE_PREFIX = 'ctm-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${version}`;
const SHELL_KEY = '/';

self.addEventListener('install', (event) => event.waitUntil(precache()));

// A new worker waits for every open tab to close, so a running page keeps the files of its own build.
self.addEventListener('activate', (event) => event.waitUntil(deleteOldCaches()));

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const { method, mode, url } = request;

    switch (strategyFor({ method, mode, url, origin: self.location.origin })) {
        case FetchStrategy.Shell:
            event.respondWith(networkThenShell(request));
            break;
        case FetchStrategy.Asset:
            event.respondWith(cacheThenNetwork(request));
            break;
        case FetchStrategy.Passthrough:
            break;
    }
});

async function precache(): Promise<void> {
    const cache = await caches.open(CACHE_NAME);

    await cache.put(SHELL_KEY, new Response(shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    await Promise.all(
        assets.map(async (path) => {
            const response = await fetch(path);

            // The host answers an unknown path with index.html and a 200.
            if (!response.ok || response.headers.get('Content-Type')?.startsWith('text/html')) {
                throw new TypeError(`Could not precache ${path}`);
            }

            await cache.put(path, response);
        }),
    );
}

async function deleteOldCaches(): Promise<void> {
    const names = await caches.keys();

    await Promise.all(
        names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)),
    );
}

async function networkThenShell(request: Request): Promise<Response> {
    try {
        return await fetch(request);
    } catch (error) {
        const cached = await caches.match(SHELL_KEY, { cacheName: CACHE_NAME });

        if (!cached) throw error;

        return cached;
    }
}

async function cacheThenNetwork(request: Request): Promise<Response> {
    // The path already identifies the content, and a host's `Vary: Origin` would hide module scripts.
    return (await caches.match(request, { cacheName: CACHE_NAME, ignoreVary: true })) ?? fetch(request);
}
