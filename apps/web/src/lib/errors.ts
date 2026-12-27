/**
 * Browser-side typed errors.
 *
 * `@ctm/errors` builds to CommonJS for the Node apps, and Vite cannot resolve its named
 * exports from browser code, so the web app declares the few errors it needs here rather
 * than throwing bare `Error`.
 */

/** Thrown when a change is attempted while the server cannot be reached. The message is shown to the user. */
export class OfflineError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'OfflineError';
    }
}

/** Thrown when a hook is used outside the provider that supplies its context. */
export class MissingProviderError extends Error {
    constructor({ hook, provider }: { hook: string; provider: string }) {
        super(`${hook} must be used within ${provider}`);
        this.name = 'MissingProviderError';
    }
}
