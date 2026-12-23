import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '@ctm/ui';
import { ICON_BUTTON_CLASS } from '../components/layout/icon-button.js';
import { SETTINGS_ITEMS } from '../components/layout/nav-items.js';
import { PHONE_QUERY, useMediaQuery } from '../hooks/useMediaQuery.js';

/** Frame for the settings pages. The sidebar lists them; a phone gets a menu page and a way back to it. */
export function SettingsLayout(): React.JSX.Element {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const current = SETTINGS_ITEMS.find((item) => item.path === pathname);

    return (
        <>
            <header className="sticky top-0 z-20 flex min-h-14 shrink-0 items-center gap-1 border-b border-hair bg-bg px-4 md:px-6">
                {current && (
                    <Link
                        to="/settings"
                        aria-label={t('settings.back')}
                        className={`${ICON_BUTTON_CLASS} -ml-3 md:hidden`}
                    >
                        <Icon name="back" />
                    </Link>
                )}
                <h1 className="text-lg font-semibold tracking-tight text-fg">
                    <span className="hidden md:inline">{t('nav.settings')}</span>
                    <span className="md:hidden">{current ? t(`settings.nav.${current.key}`) : t('nav.settings')}</span>
                </h1>
            </header>
            <Outlet />
        </>
    );
}

/** `/settings` itself: a menu on a phone, and the first page where the sidebar already is one. */
export function SettingsIndex(): React.JSX.Element {
    const { t } = useTranslation();
    const isPhone = useMediaQuery(PHONE_QUERY);

    if (!isPhone) return <Navigate to="/settings/connectors" replace />;

    return (
        <nav aria-label={t('nav.settings')}>
            {SETTINGS_ITEMS.map(({ key, path, icon }) => (
                <Link
                    key={path}
                    to={path}
                    className="flex min-h-14 items-center gap-3 border-b border-hair px-4 text-[15px] font-medium text-fg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                >
                    <Icon name={icon} />
                    <span className="flex-1">{t(`settings.nav.${key}`)}</span>
                    <Icon name="forward" className="text-muted" />
                </Link>
            ))}
        </nav>
    );
}
