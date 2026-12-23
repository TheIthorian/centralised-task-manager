import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Icon, type IconName } from '@ctm/ui';
import { SETTINGS_ITEMS, VIEW_ITEMS } from './nav-items.js';
import { SourceList } from './SourceList.js';

const LINK_CLASS =
    'flex min-h-[34px] items-center gap-2.5 rounded-ctm px-2.5 text-sm font-medium text-nav-fg transition-colors duration-press hover:bg-nav-on-bg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent';

/** Desktop navigation. In Settings it lists the settings pages and a way back. */
export function Sidebar(): React.JSX.Element {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const inSettings = pathname.startsWith('/settings');

    return (
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col overflow-y-auto border-r border-hair bg-nav-bg px-3 py-3 md:flex">
            {inSettings ? (
                <>
                    <Link to="/tasks" className={LINK_CLASS}>
                        <Icon name="back" />
                        {t('nav.backToTasks')}
                    </Link>
                    <nav aria-label={t('nav.settings')} className="mt-3 flex flex-col gap-0.5">
                        {SETTINGS_ITEMS.map(({ key, path, icon }) => (
                            <NavLink key={path} to={path} icon={icon} active={pathname === path}>
                                {t(`settings.nav.${key}`)}
                            </NavLink>
                        ))}
                    </nav>
                </>
            ) : (
                <>
                    <span className="px-2.5 pb-4 pt-1.5 text-[17px] font-semibold tracking-tight text-fg">
                        {t('app.name')}
                    </span>
                    <nav aria-label={t('nav.label')} className="flex flex-col gap-0.5">
                        {VIEW_ITEMS.map(({ key, path, icon }) => (
                            <NavLink key={path} to={path} icon={icon} active={pathname.startsWith(path)}>
                                {t(`nav.${key}`)}
                            </NavLink>
                        ))}
                    </nav>
                    <SourceList />
                    <div className="mt-auto pt-4">
                        <NavLink to="/settings/connectors" icon="settings" active={false}>
                            {t('nav.settings')}
                        </NavLink>
                    </div>
                </>
            )}
        </aside>
    );
}

function NavLink({
    to,
    icon,
    active,
    children,
}: {
    to: string;
    icon: IconName;
    active: boolean;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <Link to={to} aria-current={active ? 'page' : undefined} className={clsx(LINK_CLASS, active && 'bg-nav-on-bg')}>
            <Icon name={icon} />
            {children}
        </Link>
    );
}
