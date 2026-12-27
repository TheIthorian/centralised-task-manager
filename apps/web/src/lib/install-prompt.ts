import { useSyncExternalStore } from 'react';

/** Chromium's offer to install the app. TypeScript's DOM types leave it out because it is not a standard. */
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<unknown> };

let offer: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

/** Keep the browser's install offer for later. Call at startup: it is made once, before settings are open. */
export function captureInstallPrompt(): void {
    window.addEventListener('beforeinstallprompt', (event) => {
        if (!isInstallPrompt(event)) return;

        event.preventDefault();
        setOffer(event);
    });
    window.addEventListener('appinstalled', () => setOffer(null));
}

/** Opens the browser's install dialog, or null when the browser is not offering to install the app. */
export function useInstallPrompt(): (() => void) | null {
    const current = useSyncExternalStore(subscribe, () => offer);

    return (
        current &&
        ((): void => {
            // An offer can be used once. The browser makes another if it is still willing.
            setOffer(null);
            void current.prompt();
        })
    );
}

function setOffer(next: BeforeInstallPromptEvent | null): void {
    offer = next;
    listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void): () => void {
    listeners.add(notify);

    return () => listeners.delete(notify);
}

function isInstallPrompt(event: Event): event is BeforeInstallPromptEvent {
    return 'prompt' in event && typeof event.prompt === 'function';
}
