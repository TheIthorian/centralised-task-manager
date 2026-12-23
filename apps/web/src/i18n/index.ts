import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json' with { type: 'json' };

/**
 * English only for now. `fallbackLng` is off on purpose: a missing key should be a visible
 * bug during development rather than a key path rendered as if it were copy.
 */
export async function initI18n(): Promise<void> {
    if (i18next.isInitialized) return;

    await i18next.use(initReactI18next).init({
        lng: englishLocale(),
        // The copy is one catalogue for every region; only dates and numbers differ.
        load: 'languageOnly',
        fallbackLng: false,
        defaultNS: 'app',
        ns: ['app'],
        resources: { en: { app: en } },
        interpolation: { escapeValue: false },
    });
}

/** The reader's own English, so a date reads "12 May" or "May 12" as they expect. */
function englishLocale(): string {
    const preferred = typeof navigator === 'undefined' ? [] : navigator.languages;

    return preferred.find((language) => /^en\b/i.test(language)) ?? 'en';
}
