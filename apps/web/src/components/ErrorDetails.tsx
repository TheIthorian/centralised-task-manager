import { useTranslation } from 'react-i18next';
import config from '../config.js';

/** The raw error, for whoever is running a development build. */
export function ErrorDetails({ text }: { text: string }): React.JSX.Element | null {
    const { t } = useTranslation();

    if (!config.isDev) return null;

    return (
        <details className="text-xs">
            <summary className="cursor-pointer text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                {t('crash.details')}
            </summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-ctm bg-nav-on-bg p-3 font-mono text-fg">
                {text}
            </pre>
        </details>
    );
}
