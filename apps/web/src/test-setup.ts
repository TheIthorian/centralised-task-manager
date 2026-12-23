import '@testing-library/jest-dom';
import { toHaveNoViolations } from 'jest-axe';
import { expect } from 'vitest';
import { initI18n } from './i18n/index.js';

expect.extend(toHaveNoViolations);

// Tests query by visible text, so they need the real catalogue rather than key paths.
await initI18n();

// jsdom has no matchMedia, and components that branch on the breakpoint call it during render.
// The default answer is desktop, which is the layout the existing suites were written against.
// The proxy suite runs in the node environment, where there is no window at all.
if (typeof window !== 'undefined' && !window.matchMedia) {
    window.matchMedia = (query: string): MediaQueryList =>
        ({
            matches: false,
            media: query,
            onchange: null,
            addEventListener: (): void => {},
            removeEventListener: (): void => {},
            addListener: (): void => {},
            removeListener: (): void => {},
            dispatchEvent: (): boolean => false,
        }) as MediaQueryList;
}
