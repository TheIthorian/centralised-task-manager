import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Icon, usePresence, type IconName } from '@ctm/ui';
import { ICON_BUTTON_CLASS } from '../layout/icon-button.js';
import { useAuth } from '../../auth/AuthContext.js';
import type { NotificationDto } from '@ctm/api-client';

type Props = {
    open: boolean;
    onClose: () => void;
};

/** Kept in step with `--duration-leave`, which drives the panel's exit keyframes. */
const EXIT_MS = 240;

const TYPE_ICON: Record<NotificationDto['type'], IconName> = {
    reminder: 'bell',
    upcoming_deadline: 'calendar',
    connector_reconnect: 'link',
    daily_summary: 'list',
};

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

/** Slide-in panel showing in-app notifications with mark-read actions. */
export function NotificationPanel({ open, onClose }: Props): React.JSX.Element | null {
    const { t } = useTranslation();
    const { api } = useAuth();
    const qc = useQueryClient();
    const navigate = useNavigate();
    const { mounted, leaving } = usePresence({ open, exitDurationMs: EXIT_MS });

    const { data: notifications = [], isLoading } = useQuery({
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

    useEffect(() => {
        if (!open) return;

        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') onClose();
        };

        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [open, onClose]);

    if (!mounted) return null;

    const unread = notifications.filter((n) => !n.read);

    const handleClick = (n: NotificationDto): void => {
        if (!n.read) markReadMutation.mutate(n.id);

        const url = resolveUrl(n);

        if (url) {
            onClose();
            void navigate(url);
        }
    };

    return createPortal(
        <>
            {/* Backdrop */}
            <div
                className={clsx(
                    'fixed inset-0 z-40 bg-fg/10',
                    leaving
                        ? 'pointer-events-none motion-safe:animate-[ctm-fade-out_var(--duration-leave)_var(--ease-exit)_forwards]'
                        : 'motion-safe:animate-[ctm-fade_var(--duration-surface)_var(--ease-surface)]',
                )}
                onClick={onClose}
                aria-hidden="true"
            />

            {/* Panel */}
            <div
                role="dialog"
                aria-label={t('notifications.panel.title')}
                className={clsx(
                    'fixed top-0 right-0 z-50 flex h-full w-80 max-w-full flex-col border-l border-line bg-raised shadow-overlay',
                    leaving
                        ? 'pointer-events-none motion-safe:animate-[ctm-panel-out_var(--duration-leave)_var(--ease-exit)_forwards]'
                        : 'motion-safe:animate-[ctm-panel-in_var(--duration-surface)_var(--ease-surface)]',
                )}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-hair">
                    <span className="font-semibold text-[15px] text-fg">
                        {t('notifications.panel.title')}
                        {unread.length > 0 && (
                            <span
                                aria-label={t('notifications.panel.unreadCount', { count: unread.length })}
                                className="ml-2 rounded-full bg-primary text-primary-fg text-xs font-semibold px-1.5 py-0.5"
                            >
                                {unread.length}
                            </span>
                        )}
                    </span>
                    <div className="flex items-center gap-3">
                        {unread.length > 0 && (
                            <button
                                type="button"
                                onClick={() => markAllMutation.mutate()}
                                disabled={markAllMutation.isPending}
                                className="min-h-11 rounded-ctm text-[13px] font-medium text-accent disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:min-h-0"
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
                    </div>
                </div>

                {/* List */}
                <div className="flex-1 overflow-y-auto">
                    {isLoading && (
                        <p className="text-center text-sm text-muted py-8">{t('common.loading')}</p>
                    )}

                    {!isLoading && notifications.length === 0 && (
                        <p className="text-center text-sm text-muted py-8">
                            {t('notifications.panel.empty')}
                        </p>
                    )}

                    {notifications.map((n) => (
                        <button
                            key={n.id}
                            type="button"
                            onClick={() => handleClick(n)}
                            className={`w-full text-left px-4 py-3 border-b border-hair flex gap-3 items-start transition-colors hover:bg-nav-on-bg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                                n.read ? 'text-muted' : 'text-fg'
                            }`}
                        >
                            <Icon name={TYPE_ICON[n.type]} className="mt-0.5 text-muted" />
                            <div className="flex-1 min-w-0">
                                <p className="font-medium text-sm truncate">{n.title}</p>
                                {n.body && (
                                    <p className="text-[13px] text-muted mt-0.5 line-clamp-2 whitespace-pre-line">
                                        {n.body}
                                    </p>
                                )}
                                <p className="text-xs text-muted mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                            </div>
                            {!n.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0 mt-1.5" />}
                        </button>
                    ))}
                </div>
            </div>
        </>,
        document.body,
    );
}
