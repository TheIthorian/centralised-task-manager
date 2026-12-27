import { useId } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Banner, Button, Icon, Sheet, Skeleton, type IconName } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { formatDay, formatTime } from '../../lib/format-task.js';
import { addDays, startOfDay } from '../../lib/task-timing.js';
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

/** What has happened since the reader last looked, newest day first. */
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
    const unreadCount = notifications.filter((n) => !n.read).length;
    const groups = groupByDay({ notifications, now: new Date() });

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
            <header className="flex shrink-0 items-center gap-2 px-5 pb-4 md:pt-4">
                <div className="min-w-0 flex-1">
                    <h2 id={headingId} className="text-base font-semibold text-fg">
                        {t('notifications.panel.title')}
                    </h2>
                    <p aria-live="polite" className="text-[13px] tabular-nums text-muted">
                        {unreadCount > 0 && t('notifications.panel.unreadCount', { count: unreadCount })}
                    </p>
                </div>
                {unreadCount > 0 && (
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

                {groups.map(({ key, items }) => (
                    <section key={key} aria-labelledby={`${headingId}-${key}`}>
                        <header className="flex items-center gap-2 px-2 pb-2 text-[13px]">
                            <h3 id={`${headingId}-${key}`} className="font-semibold text-fg">
                                {t(`notifications.panel.groups.${key}`)}
                            </h3>
                            <span className="tabular-nums text-muted">{items.length}</span>
                        </header>
                        <ul className="flex flex-col gap-2">
                            {items.map((n) => (
                                <li key={n.id}>
                                    <NotificationRow
                                        notification={n}
                                        dated={key === 'earlier'}
                                        onOpen={() => handleOpen(n)}
                                    />
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </Sheet>
    );
}

type NotificationGroup = { key: 'today' | 'yesterday' | 'earlier'; items: NotificationDto[] };

/** Sections by local calendar day. A day with nothing in it is left out. */
function groupByDay({ notifications, now }: { notifications: NotificationDto[]; now: Date }): NotificationGroup[] {
    const today = startOfDay(now);
    const yesterday = addDays({ date: today, days: -1 });
    const groups: Record<NotificationGroup['key'], NotificationDto[]> = { today: [], yesterday: [], earlier: [] };

    for (const notification of notifications) {
        const created = new Date(notification.createdAt);

        if (created >= today) groups.today.push(notification);
        else if (created >= yesterday) groups.yesterday.push(notification);
        else groups.earlier.push(notification);
    }

    return (['today', 'yesterday', 'earlier'] as const)
        .map((key) => ({ key, items: groups[key] }))
        .filter(({ items }) => items.length > 0);
}

type NotificationRowProps = {
    notification: NotificationDto;
    /** Show the day as well as the time. */
    dated: boolean;
    onOpen: () => void;
};

function NotificationRow({ notification, dated, onOpen }: NotificationRowProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { type, title, body, read, createdAt } = notification;
    const date = new Date(createdAt);
    const time = formatTime({ date, locale: i18n.language });

    return (
        <button
            type="button"
            onClick={onOpen}
            className="flex min-h-11 w-full cursor-pointer items-start gap-2.5 rounded-ctm border border-line px-3 py-[var(--ctm-row-y)] text-left transition-colors duration-press hover:bg-nav-on-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
            <Icon
                name={TYPE_ICON[type]}
                className={clsx('mt-0.5', !read && type === 'connector_reconnect' ? 'text-warn' : 'text-muted')}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={clsx('line-clamp-2 text-sm', read ? 'text-muted' : 'font-medium text-fg')}>
                    {title}
                </span>
                {body && <span className="line-clamp-2 whitespace-pre-line text-[13px] text-muted">{body}</span>}
                <time dateTime={createdAt} className="text-xs tabular-nums text-muted">
                    {dated ? t('tasks.dayAtTime', { day: formatDay({ date, locale: i18n.language }), time }) : time}
                </time>
            </span>
            {!read && (
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent">
                    <span className="sr-only">{t('notifications.panel.unread')}</span>
                </span>
            )}
        </button>
    );
}

/** Resolve the URL to navigate to when a notification is clicked. */
function resolveUrl(n: NotificationDto): string | null {
    const { data } = n;

    if (!data) return null;

    if (data.type === 'reminder' && data.taskId) return `/day?taskId=${data.taskId}`;
    if (data.type === 'reminder') return '/tasks';
    if (data.type === 'upcoming_deadline') return '/tasks?due=today,week';
    if (data.type === 'connector_reconnect') return '/settings/connectors';
    if (data.type === 'daily_summary') return '/day';

    return null;
}
