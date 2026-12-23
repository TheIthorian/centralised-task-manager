import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Icon } from '@ctm/ui';
import { VIEW_ITEMS } from './nav-items.js';

/** Phone navigation. Carries safe-area padding so it clears the home indicator. */
export function BottomTabs(): React.JSX.Element {
    const { t } = useTranslation();
    const { pathname } = useLocation();

    return (
        <nav
            aria-label={t('nav.label')}
            className="fixed inset-x-0 bottom-0 z-40 flex border-t border-hair bg-nav-bg pb-[env(safe-area-inset-bottom)] md:hidden"
        >
            {VIEW_ITEMS.map(({ key, path, icon }) => {
                const active = pathname.startsWith(path);

                return (
                    <Link
                        key={path}
                        to={path}
                        aria-current={active ? 'page' : undefined}
                        className={clsx(
                            'flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium',
                            'transition-colors duration-press',
                            'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                            active ? 'text-accent' : 'text-muted',
                        )}
                    >
                        <Icon name={icon} size={18} />
                        {t(`nav.${key}`)}
                    </Link>
                );
            })}
        </nav>
    );
}
