import type { TFunction } from 'i18next';
import type { TaskDto } from '@ctm/api-client';
import { daysBetween, daysLeft, isLate, startOfDay, timingOf } from './task-timing.js';

type FormatParams = { task: TaskDto; now: Date; locale: string; t: TFunction };

/** One phrase for when a task falls, or nothing when it has no timing at all. */
export function formatDueLabel({
    task,
    now,
    locale,
    t,
}: FormatParams): { label: string; overdue: boolean } | undefined {
    const timing = timingOf({ task, now });

    if (timing.kind === 'none') return undefined;
    if (timing.kind === 'someday') return { label: t('tasks.someday'), overdue: false };

    if (timing.kind === 'window') {
        return {
            label: t('tasks.byWindow', {
                date: formatDay({ date: timing.closes, locale }),
                left: formatDaysLeft({ closes: timing.closes, now, t }),
            }),
            overdue: false,
        };
    }

    const day = dayName({ date: timing.day, now, locale, t });

    if (isLate({ task, now })) {
        const count = daysBetween({ from: timing.day, to: startOfDay(now) });

        return { label: t('tasks.lateSince', { day, late: t('tasks.daysLate', { count }) }), overdue: true };
    }

    if (timing.kind === 'day') return { label: day, overdue: false };

    return { label: t('tasks.dayAtTime', { day, time: formatTime({ date: timing.start, locale }) }), overdue: false };
}

/** "3 days left", or "Last day" once there are none after this one. */
export function formatDaysLeft({ closes, now, t }: { closes: Date; now: Date; t: TFunction }): string {
    const count = daysLeft({ closes, now });

    return count === 0 ? t('tasks.lastDay') : t('tasks.daysLeft', { count });
}

/** A length in the largest units that fit: 45m, 1h 30m, 2d. */
export function formatMinutes({ minutes, t }: { minutes: number; t: TFunction }): string {
    if (minutes >= 24 * 60 && minutes % (24 * 60) === 0) return t('units.days', { count: minutes / (24 * 60) });

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    if (hours === 0) return t('units.minutes', { count: rest });
    if (rest === 0) return t('units.hours', { count: hours });

    return `${t('units.hours', { count: hours })} ${t('units.minutes', { count: rest })}`;
}

/** Weekday, day and month, such as "Sun, 17 May". */
export function formatDay({ date, locale }: { date: Date; locale: string }): string {
    return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
}

/** Clock time in the reader's locale. */
export function formatTime({ date, locale }: { date: Date; locale: string }): string {
    return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
}

function dayName({ date, now, locale, t }: { date: Date; now: Date; locale: string; t: TFunction }): string {
    const away = daysBetween({ from: startOfDay(now), to: date });

    if (away === 0) return t('tasks.today');
    if (away === 1) return t('tasks.tomorrow');

    return formatDay({ date, locale });
}
