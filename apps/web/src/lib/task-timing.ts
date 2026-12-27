import type { TaskDto } from '@ctm/api-client';

/** When a task is meant to happen, as one value rather than two nullable fields. */
export type TaskTiming =
    | { kind: 'day'; day: Date }
    | { kind: 'time'; day: Date; start: Date }
    | { kind: 'window'; opens: Date; closes: Date }
    | { kind: 'someday' }
    | { kind: 'none' };

/** A task with no length still has to take up room on the day. */
export const DEFAULT_MINUTES = 30;

const DAY_MS = 86_400_000;

/** Reads the two stored deadline fields as a single timing. A due date wins if both are present. */
export function timingOf({ task, now }: { task: TaskDto; now: Date }): TaskTiming {
    if (task.due) {
        if (isDateOnly(task.due.date)) return { kind: 'day', day: dayFromKey(task.due.date) };

        const start = new Date(task.due.date);

        return { kind: 'time', day: startOfDay(start), start };
    }

    if (!task.fuzzyDeadline) return { kind: 'none' };
    if (task.fuzzyDeadline.type === 'someday') return { kind: 'someday' };

    return { kind: 'window', ...windowFor({ type: task.fuzzyDeadline.type, now }) };
}

/** The days a fuzzy deadline covers: this Monday to Sunday, or this whole month. */
export function windowFor({ type, now }: { type: 'this_week' | 'this_month'; now: Date }): {
    opens: Date;
    closes: Date;
} {
    if (type === 'this_week') {
        const opens = startOfWeek(now);

        return { opens, closes: addDays({ date: opens, days: 6 }) };
    }

    return {
        opens: new Date(now.getFullYear(), now.getMonth(), 1),
        closes: new Date(now.getFullYear(), now.getMonth() + 1, 0),
    };
}

/** Whole days between today and the window's last day. Zero on the last day. */
export function daysLeft({ closes, now }: { closes: Date; now: Date }): number {
    return daysBetween({ from: startOfDay(now), to: closes });
}

/** How much of a window has passed, from 0 to 1. */
export function windowElapsed({ opens, closes, now }: { opens: Date; closes: Date; now: Date }): number {
    return daysBetween({ from: opens, to: startOfDay(now) }) / (daysBetween({ from: opens, to: closes }) + 1);
}

/** True once the day a task was due has passed. A task due earlier today is not late. */
export function isLate({ task, now }: { task: TaskDto; now: Date }): boolean {
    if (task.completed) return false;

    const timing = timingOf({ task, now });

    return (timing.kind === 'day' || timing.kind === 'time') && timing.day < startOfDay(now);
}

/** Length in minutes, falling back to a slot big enough to see and grab. */
export function minutesOf(task: TaskDto): number {
    if (!task.duration) return DEFAULT_MINUTES;

    return task.duration.unit === 'minute' ? task.duration.amount : task.duration.amount * 24 * 60;
}

/** Orders tasks by when they fall: dated first, then windows by closing day, then the rest. */
export function compareByTiming({ a, b, now }: { a: TaskDto; b: TaskDto; now: Date }): number {
    return sortValue({ task: a, now }) - sortValue({ task: b, now }) || a.title.localeCompare(b.title);
}

/** The value the API stores for a day with no time: midnight UTC, whatever the reader's timezone. */
export function toDateOnlyIso(day: Date): string {
    return `${toDateKey(day)}T00:00:00.000Z`;
}

/** Local YYYY-MM-DD. */
export function toDateKey(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
}

/** Local midnight on the day a YYYY-MM-DD prefix names. */
export function dayFromKey(key: string): Date {
    const [year = 0, month = 1, day = 1] = key.slice(0, 10).split('-').map(Number);

    return new Date(year, month - 1, day);
}

/** Local midnight. */
export function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Monday of the week containing the date. */
export function startOfWeek(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
}

/** The date shifted by whole calendar days, so a clock change never moves it. */
export function addDays({ date, days }: { date: Date; days: number }): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Calendar days from one local midnight to another. */
export function daysBetween({ from, to }: { from: Date; to: Date }): number {
    return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);
}

/** Connectors without a time of day send midnight UTC, so that instant means "no time". */
export function isDateOnly(iso: string): boolean {
    return iso.length === 10 || /T00:00(:00(\.0+)?)?(Z|\+00:00)?$/.test(iso);
}

function sortValue({ task, now }: { task: TaskDto; now: Date }): number {
    const timing = timingOf({ task, now });

    if (timing.kind === 'time') return timing.start.getTime();
    // After every timed task on the same day, before anything on the next.
    if (timing.kind === 'day') return timing.day.getTime() + DAY_MS - 2;
    if (timing.kind === 'window') return timing.closes.getTime() + DAY_MS - 1;

    return timing.kind === 'someday' ? Number.MAX_SAFE_INTEGER - 1 : Number.MAX_SAFE_INTEGER;
}
