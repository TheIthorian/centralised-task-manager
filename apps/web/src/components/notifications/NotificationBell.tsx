import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@ctm/ui';
import { useAuth } from '../../auth/AuthContext.js';
import { ICON_BUTTON_CLASS } from '../layout/icon-button.js';
import { NotificationPanel } from './NotificationPanel.js';

/** Opens the notifications and says how many are unread. */
export function NotificationBell(): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const [open, setOpen] = useState(false);
    // Sheet takes focus again whenever its onClose changes, so a refetch must not hand it a new one.
    const close = useCallback(() => setOpen(false), []);
    const { data: notifications = [] } = useQuery({
        queryKey: ['notifications'],
        queryFn: () => api.listNotifications(),
    });
    const unread = notifications.filter((notification) => !notification.read).length;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={
                    unread > 0 ? t('notifications.panel.openWithUnread', { count: unread }) : t('nav.notifications')
                }
                className={`${ICON_BUTTON_CLASS} relative`}
            >
                <Icon name="bell" />
                {unread > 0 && (
                    <span
                        aria-hidden="true"
                        className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-fg"
                    >
                        {unread > 99 ? '99+' : unread}
                    </span>
                )}
            </button>
            <NotificationPanel open={open} onClose={close} />
        </>
    );
}
