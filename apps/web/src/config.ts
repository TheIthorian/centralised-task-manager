const config = {
    apiUrl: '/api',
    isDev: import.meta.env.DEV as boolean,
    // Only a build has a worker to register: the dev server produces no file list to cache.
    serviceWorkerEnabled: import.meta.env.PROD && import.meta.env['VITE_SERVICE_WORKER_DISABLED'] !== 'true',
} as const;

export default config;
