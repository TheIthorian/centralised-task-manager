import { useId } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Banner, Button, Icon, Sheet, Skeleton, type IconName } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { describeNotification, formatNotificationAge } from '../../lib/format-notification.js';
import { ICON_BUTTON_CLASS } from '../layout/icon-button.js';
import type { NotificationDto } from '@ctm/api-client';

type Props = {
    open: boolean;
    onClose: () => void;
};

const TYPE_ICON: Record<NotificationDto['type'], IconName> = {
    reminder: 'bell',
    upcoming_deadline: 'calendar',
    connector_reconnect: 'link',
    daily_summary: 'list',
};

/** What has happened since the reader last looked, then what they have already seen. */
export function NotificationPanel({ open, onClose }: Props): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const qc = useQueryClient();
    const navigate = useNavigate();
    const headingId = useId();

    const query = useQuery({
        queryKey: ['notifications'],
        queryFn: () => api.listNotifications(),
        enabled: open,
        refetchInterval: open ? 30_000 : false,
    });

    const markReadMutation = useMutation({
        mutationFn: (id: string) => api.markNotificationRead({ id }),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
    });

    const markAllMutation = useMutation({
        mutationFn: () => api.markAllNotificationsRead(),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
    });

    const notifications = query.data ?? [];
    const unread = notifications.filter((n) => !n.read);
    const unreadLabel = unread.length > 0 ? t('notifications.panel.unreadCount', { count: unread.length }) : '';
    const groups = [
        { key: 'unread', heading: unreadLabel, items: unread },
        { key: 'read', heading: t('notifications.panel.read'), items: notifications.filter((n) => n.read) },
    ].filter(({ items }) => items.length > 0);

    const handleOpen = (n: NotificationDto): void => {
        if (!n.read) markReadMutation.mutate(n.id);

        const url = resolveUrl(n);

        if (url) {
            onClose();
            void navigate(url);
        }
    };

    return (
        <Sheet
            open={open}
            onClose={onClose}
            labelledBy={headingId}
            dragHandleLabel={t('notifications.panel.close')}
            desktopWidthClassName="md:w-[344px]"
        >
            <header className="flex shrink-0 items-center gap-2 pr-5 pb-3 pl-6 md:pt-4">
                <h2 id={headingId} className="min-w-0 flex-1 text-base font-semibold text-fg">
                    {t('notifications.panel.title')}
                </h2>
                <p aria-live="polite" className="sr-only">
                    {unreadLabel}
                </p>
                {unread.length > 0 && (
                    <button
                        type="button"
                        onClick={() => markAllMutation.mutate()}
                        disabled={markAllMutation.isPending}
                        className="min-h-11 shrink-0 cursor-pointer rounded-ctm px-1 text-[13px] font-medium text-accent disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:min-h-[34px]"
                    >
                        {t('notifications.panel.markAllRead')}
                    </button>
                )}
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('notifications.panel.close')}
                    className={ICON_BUTTON_CLASS}
                >
                    <Icon name="close" />
                </button>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-6">
                {query.isPending && (
                    <div role="status" aria-label={t('common.loading')} className="px-2 pt-1">
                        <Skeleton rows={4} />
                    </div>
                )}

                {query.isError && (
                    <Banner
                        tone="warn"
                        title={t('notifications.panel.loadFailed')}
                        body={getErrorMessage(query.error, t('errors.tryAgain'))}
                        action={
                            <Button
                                variant="secondary"
                                className="mt-1.5 self-start"
                                onClick={() => void query.refetch()}
                            >
                                {t('common.retry')}
                            </Button>
                        }
                    />
                )}

                {markAllMutation.isError && (
                    <Banner
                        tone="warn"
                        title={t('errors.notSaved')}
                        body={getErrorMessage(markAllMutation.error, t('errors.tryAgain'))}
                    />
                )}

                {query.isSuccess && notifications.length === 0 && (
                    <p className="px-2 text-sm text-muted">{t('notifications.panel.empty')}</p>
                )}

                {groups.map(({ key, heading, items }) => (
                    <section key={key} aria-labelledby={`${headingId}-${key}`}>
                        <h3
                            id={`${headingId}-${key}`}
                            className="px-3 pb-2 text-[13px] font-semibold tabular-nums text-fg"
                        >
                            {heading}
                        </h3>
                        <ul
                            className={
                                key === 'unread' ? 'flex flex-col gap-2' : 'divide-y divide-hair border-t border-hair'
                            }
                        >
                            {items.map((n) => (
                                <li key={n.id}>
                                    <NotificationRow notification={n} onOpen={() => handleOpen(n)} />
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </Sheet>
    );
}

type NotificationRowProps = {
    notification: NotificationDto;
    onOpen: () => void;
};

/** Boxed while unread, so what is new stands apart from what has been seen. */
function NotificationRow({ notification, onOpen }: NotificationRowProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { type, read, createdAt } = notification;
    const { lead, detail } = describeNotification({ notification, locale: i18n.language, t });
    const broken = !read && type === 'connector_reconnect';

    return (
        <button
            type="button"
            onClick={onOpen}
            className={clsx(
                'flex min-h-11 w-full cursor-pointer items-start gap-2.5 rounded-ctm border border-transparent px-3 py-[var(--ctm-row-y)] text-left transition-colors duration-press focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                read && 'hover:bg-nav-on-bg',
                !read && !broken && 'bg-selected hover:border-block-line',
                broken && 'bg-warn-bg hover:border-warn-line',
            )}
        >
            <Icon name={TYPE_ICON[type]} className={clsx('mt-0.5', broken ? 'text-warn' : 'text-muted')} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={clsx('line-clamp-2 text-sm', read ? 'text-muted' : 'font-medium text-fg')}>
                    {lead}
                </span>
                {detail && (
                    <span className={clsx('line-clamp-2 text-[13px]', broken ? 'text-warn' : 'text-muted')}>
                        {detail}
                    </span>
                )}
            </span>
            <time dateTime={createdAt} className="mt-0.5 shrink-0 text-xs tabular-nums text-muted">
                {formatNotificationAge({ date: new Date(createdAt), now: new Date(), locale: i18n.language, t })}
            </time>
        </button>
    );
}

/** Resolve the URL to navigate to when a notification is clicked. */
function resolveUrl(n: NotificationDto): string | null {
    const { type, data } = n;

    if (type === 'connector_reconnect') return '/settings/connectors';
    if (!data) return null;

    if (data.type === 'reminder' && data.taskId) return `/day?taskId=${data.taskId}`;
    if (data.type === 'reminder') return '/tasks';
    if (data.type === 'upcoming_deadline') return '/tasks?due=today,week';
    if (data.type === 'daily_summary') return '/day';

    return null;
}
