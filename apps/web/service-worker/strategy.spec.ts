import { describe, expect, it } from 'vitest';
import { FetchStrategy, strategyFor } from './strategy.js';

const origin = 'https://app.test';

function strategy({ path, method = 'GET', mode = 'cors' }: { path: string; method?: string; mode?: string }): string {
    return strategyFor({ method, mode, origin, url: new URL(path, origin).href });
}

describe('strategyFor', () => {
    it('serves the shell for app navigations', () => {
        expect(strategy({ path: '/tasks?view=today', mode: 'navigate' })).toBe(FetchStrategy.Shell);
        expect(strategy({ path: '/apiary', mode: 'navigate' })).toBe(FetchStrategy.Shell);
    });

    it('serves fingerprinted files from the cache', () => {
        expect(strategy({ path: '/assets/index-abc.js' })).toBe(FetchStrategy.Asset);
    });

    it.each(['/api', '/api/tasks', '/api/oauth/authorize', '/.well-known/openid-configuration/api'])(
        'never handles %s, including as a navigation',
        (path) => {
            expect(strategy({ path })).toBe(FetchStrategy.Passthrough);
            expect(strategy({ path, mode: 'navigate' })).toBe(FetchStrategy.Passthrough);
        },
    );

    it('leaves writes, other origins and unfingerprinted files alone', () => {
        expect(strategy({ path: '/assets/index-abc.js', method: 'POST' })).toBe(FetchStrategy.Passthrough);
        expect(strategy({ path: 'https://other.test/assets/a.js' })).toBe(FetchStrategy.Passthrough);
        expect(strategy({ path: '/favicon.svg' })).toBe(FetchStrategy.Passthrough);
    });
});
