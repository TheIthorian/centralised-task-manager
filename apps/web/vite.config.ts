import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import svgr from 'vite-plugin-svgr';
import { serviceWorkerPlugin } from './service-worker/plugin.js';

export default defineConfig(({ command, mode }) => {
    const env = loadEnv(mode, __dirname, '');
    const apiOrigin = env['API_ORIGIN'];

    // Only the dev proxy needs this. The built bundle calls /api on its own origin, and
    // the Pages Function reads API_ORIGIN at request time from wrangler.toml — so
    // requiring it at build time would break CI for no gain.
    if (command === 'serve' && !apiOrigin) {
        throw new Error('API_ORIGIN is not set. Copy apps/web/.env.example to apps/web/.env.');
    }

    const workerDisabled = env['VITE_SERVICE_WORKER_DISABLED'];

    if (workerDisabled && !['true', 'false'].includes(workerDisabled)) {
        throw new Error(`VITE_SERVICE_WORKER_DISABLED must be true or false, not "${workerDisabled}".`);
    }

    return {
        plugins: [react(), tailwindcss(), svgr(), workerDisabled !== 'true' && serviceWorkerPlugin()],
        server: {
            host: '0.0.0.0',
            port: 5173,
            proxy: {
                '/api': {
                    target: apiOrigin,
                    changeOrigin: true,
                    ws: true,
                    rewrite: (path: string): string => path.replace(/^\/api(?=\/|$)/, '') || '/',
                    headers: { 'X-Ctm-Client': 'web' },
                },
            },
        },
    };
});
