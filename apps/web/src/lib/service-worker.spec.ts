import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncServiceWorker } from './service-worker.js';

const register = vi.fn();
const unregister = vi.fn();
const deleteCache = vi.fn();

function stubBrowser(): void {
    vi.stubGlobal('navigator', {
        serviceWorker: { register, getRegistrations: vi.fn().mockResolvedValue([{ unregister }]) },
    });
    vi.stubGlobal('caches', { keys: vi.fn().mockResolvedValue(['ctm-shell-1', 'other']), delete: deleteCache });
}

describe('syncServiceWorker', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it('registers the worker when enabled', async () => {
        stubBrowser();
        await syncServiceWorker({ enabled: true });

        expect(register).toHaveBeenCalledWith('/sw.js');
        expect(unregister).not.toHaveBeenCalled();
    });

    it('removes an earlier worker and only its caches when disabled', async () => {
        stubBrowser();
        await syncServiceWorker({ enabled: false });

        expect(register).not.toHaveBeenCalled();
        expect(unregister).toHaveBeenCalledTimes(1);
        expect(deleteCache.mock.calls).toEqual([['ctm-shell-1']]);
    });

    it('does not throw when registration fails', async () => {
        stubBrowser();
        register.mockRejectedValueOnce(new Error('blocked'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        await expect(syncServiceWorker({ enabled: true })).resolves.toBeUndefined();
        expect(log).toHaveBeenCalled();
    });

    it('does nothing in a browser without service workers', async () => {
        vi.stubGlobal('navigator', {});

        await expect(syncServiceWorker({ enabled: true })).resolves.toBeUndefined();
    });
});
