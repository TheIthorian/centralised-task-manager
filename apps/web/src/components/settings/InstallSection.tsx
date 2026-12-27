import { useTranslation } from 'react-i18next';
import { Button } from '@ctm/ui';
import { useInstallPrompt } from '../../lib/install-prompt.js';

/** Offers to install the app, in browsers that allow it and only while it is not installed. */
export function InstallSection(): React.JSX.Element | null {
    const { t } = useTranslation();
    const install = useInstallPrompt();

    if (!install) return null;

    return (
        <section className="flex flex-col items-start gap-3 border-t border-hair pt-6">
            <h3 className="text-sm font-semibold text-fg">{t('install.title')}</h3>
            <Button variant="secondary" onClick={install}>
                {t('install.action')}
            </Button>
        </section>
    );
}
