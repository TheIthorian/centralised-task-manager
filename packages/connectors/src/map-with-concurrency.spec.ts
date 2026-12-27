import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from './map-with-concurrency.js';

describe('mapWithConcurrency', () => {
    it('keeps input order and never exceeds the limit', async () => {
        let inFlight = 0;
        let peak = 0;

        const results = await mapWithConcurrency({
            items: [5, 1, 4, 2, 3],
            limit: 2,
            fn: async (ms) => {
                peak = Math.max(peak, ++inFlight);
                await new Promise((resolve) => setTimeout(resolve, ms));
                inFlight--;

                return ms * 10;
            },
        });

        expect(results).toEqual([50, 10, 40, 20, 30]);
        expect(peak).toBe(2);
    });

    it('rejects when a call fails', async () => {
        const failing = mapWithConcurrency({ items: [1], limit: 2, fn: () => Promise.reject(new TypeError('no')) });

        await expect(failing).rejects.toThrow('no');
    });
});
