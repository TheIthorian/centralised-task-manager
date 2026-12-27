const WORKER_URL = '/sw.js';
const CACHE_PREFIX = 'ctm-shell-';

/**
 * Register the service worker, or remove one left by an earlier build when it is disabled.
 * The app works without it, so a failure is logged and not thrown.
 */
export async function syncServiceWorker({ enabled }: { enabled: boolean }): Promise<void> {
    if (!('serviceWorker' in navigator)) return;

    try {
        if (enabled) await navigator.serviceWorker.register(WORKER_URL);
        else await removeServiceWorker();
    } catch (error) {
        console.error('Service worker setup failed', error);
    }
}

async function removeServiceWorker(): Promise<void> {
    const registrations = await navigator.serviceWorker.getRegistrations();

    await Promise.all(registrations.map((registration) => registration.unregister()));

    const names = await caches.keys();

    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)));
}
