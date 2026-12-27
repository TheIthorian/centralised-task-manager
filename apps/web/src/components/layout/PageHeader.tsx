import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Icon, Kbd } from '@ctm/ui';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { ICON_BUTTON_CLASS } from './icon-button.js';
import { NotificationBell } from '../notifications/NotificationBell.js';

type PageHeaderProps = {
    title: string;
    summary?: string;
    /** Date paging, or whatever else belongs beside the title. */
    controls?: React.ReactNode;
};

/** The bar at the top of every task view: where you are, search, and the way to add a task. */
export function PageHeader({ title, summary, controls }: PageHeaderProps): React.JSX.Element {
    const { t } = useTranslation();
    const { setOverlay, actions } = useWorkspace();

    return (
        <>
            <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-x-1 border-b border-hair bg-bg px-4 py-2 md:min-h-14 md:flex-nowrap md:gap-x-2 md:px-5">
                <div className="flex min-w-0 flex-1 flex-col md:flex-row md:flex-wrap md:items-center md:gap-x-3.5">
                    <h1 className="truncate text-lg font-semibold tracking-tight text-fg">{title}</h1>
                    {summary && (
                        <p aria-live="polite" className="truncate text-[13px] text-muted md:text-sm">
                            {summary}
                        </p>
                    )}
                </div>
                {controls && <div className="order-last basis-full md:order-none md:basis-auto">{controls}</div>}
                <button
                    type="button"
                    onClick={() => setOverlay('search')}
                    aria-label={t('palette.open')}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-ctm text-sm text-muted transition-colors duration-press hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-[34px] md:w-auto md:border md:border-line md:px-2.5"
                >
                    <Icon name="search" />
                    <span aria-hidden="true" className="hidden items-center gap-6 lg:flex">
                        {t('nav.search')}
                        <Kbd>⌘K</Kbd>
                    </span>
                </button>
                <NotificationBell />
                <Link to="/settings" aria-label={t('nav.settings')} className={`${ICON_BUTTON_CLASS} md:hidden`}>
                    <Icon name="settings" />
                </Link>
                <Button
                    onClick={() => setOverlay('newTask')}
                    disabled={actions.readOnly}
                    aria-label={t('tasks.newTask')}
                    className="h-11 w-11 shrink-0 !px-0 md:h-[34px] md:w-auto md:!px-3"
                >
                    <Icon name="plus" />
                    <span className="hidden md:inline">{t('tasks.newTask')}</span>
                </Button>
            </header>
            {actions.failure && (
                <div className="px-4 pt-3 md:px-5">
                    <Banner
                        tone="warn"
                        title={t('tasks.writeFailed.title')}
                        body={actions.failure}
                        action={
                            <button
                                type="button"
                                onClick={actions.dismissFailure}
                                className="self-start rounded-ctm text-[13px] font-medium text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                                {t('common.dismiss')}
                            </button>
                        }
                    />
                </div>
            )}
        </>
    );
}
