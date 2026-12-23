import { useTranslation } from 'react-i18next';
import { AppearanceSection } from '../components/settings/AppearanceSection.js';
import { SettingsPage } from '../components/settings/SettingsPage.js';

/** Settings: how the app looks on this device. */
export function AppearancePage(): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <SettingsPage title={t('settings.appearance.title')} description={t('settings.appearance.description')}>
            <AppearanceSection />
        </SettingsPage>
    );
}
