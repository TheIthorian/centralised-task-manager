import type { TFunction } from 'i18next';
import type { NotificationDto } from '@ctm/api-client';
import { formatDay, formatTime } from './format-task.js';
import { getSourceLabel } from './source-labels.js';
import { addDays, startOfDay } from './task-timing.js';

type DescribeParams = { notification: NotificationDto; locale: string; t: TFunction };

/** What a notification is about, then the detail under it. */
export function describeNotification({ notification, locale, t }: DescribeParams): { lead: string; detail: string } {
    const { type, data, title, body } = notification;
    const lines = linesOf(body);

    // A reminder set on a task carries the task's name in its body.
    if (type === 'reminder' && data?.type === 'reminder' && data.taskId && body) return { lead: body, detail: title };

    // Discord reports its own expiry in prose, under another notification's data.
    if (type === 'connector_reconnect' && data?.type === 'connector_reconnect' && lines.length > 0) {
        const sources = new Intl.ListFormat(locale).format(lines.map(getSourceLabel));

        return {
            lead: t('notifications.panel.needsReconnect', { count: lines.length, sources }),
            detail: t('common.reconnect'),
        };
    }

    return { lead: title, detail: new Intl.ListFormat(locale, { type: 'unit' }).format(lines) };
}

/** The clock time today, the day before that. */
export function formatNotificationAge({
    date,
    now,
    locale,
    t,
}: {
    date: Date;
    now: Date;
    locale: string;
    t: TFunction;
}): string {
    const today = startOfDay(now);

    if (date >= today) return formatTime({ date, locale });
    if (date >= addDays({ date: today, days: -1 })) return t('notifications.panel.yesterday');

    return formatDay({ date, locale });
}

/** The API sends a list as one bulleted line per item. */
function linesOf(body: string): string[] {
    return body
        .split('\n')
        .map((line) => line.replace(/^•\s*/, '').trim())
        .filter(Boolean);
}
