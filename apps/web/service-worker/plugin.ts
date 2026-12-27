import type { Plugin } from 'vite';
import type { PrecacheManifest } from './precache-manifest.js';

const FILE_NAME = 'sw.js';
const PLACEHOLDER = '__PRECACHE_MANIFEST__';

/** Builds the service worker to `/sw.js` with the list of files it has to cache. */
export function serviceWorkerPlugin(): Plugin {
    return {
        name: 'ctm:service-worker',
        apply: 'build',
        buildStart(): void {
            this.emitFile({ type: 'chunk', id: 'service-worker/sw.ts', fileName: FILE_NAME });
        },
        generateBundle: {
            order: 'post',
            async handler(_options, bundle): Promise<void> {
                const worker = bundle[FILE_NAME];
                const html = bundle['index.html'];

                if (worker?.type !== 'chunk' || html?.type !== 'asset') {
                    return this.error('The service worker needs both sw.js and index.html in the bundle.');
                }

                if (!worker.code.includes(PLACEHOLDER)) {
                    return this.error(`sw.js has no ${PLACEHOLDER} to replace.`);
                }

                const shell = typeof html.source === 'string' ? html.source : new TextDecoder().decode(html.source);
                const assets = Object.keys(bundle)
                    .filter((name) => name.startsWith('assets/'))
                    .sort()
                    .map((name) => `/${name}`);
                const manifest: PrecacheManifest = {
                    version: await digest(JSON.stringify({ shell, assets })),
                    shell,
                    assets,
                };

                // A replacer function, because `$` in the HTML is special in a replacement string.
                worker.code = worker.code.replace(PLACEHOLDER, () => JSON.stringify(manifest));
            },
        },
    };
}

async function digest(text: string): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));

    return Array.from(new Uint8Array(hash).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
