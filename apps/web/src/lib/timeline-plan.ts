import type { TaskDto } from '@ctm/api-client';
import { upcomingDays } from './recurrence.js';
import { addDays, compareByTiming, daysBetween, isLate, startOfWeek, timingOf } from './task-timing.js';

export const TIMELINE_WEEKS = 8;

const DAYS = TIMELINE_WEEKS * 7;

/** One task's marks, in days from the first day drawn. */
export type TimelineRow =
    | { kind: 'window'; task: TaskDto; first: number; last: number; opens: Date; closes: Date }
    | { kind: 'date'; task: TaskDto; at: number; late: boolean; repeats: number[] };

export type TimelinePlan = {
    from: Date;
    weeks: Date[];
    today: number;
    rows: TimelineRow[];
    /** Dated after the last week drawn. */
    beyond: number;
    /** Someday tasks and tasks with no timing, which have no place on a line of days. */
    undated: number;
};

/** Lays open tasks along the next eight weeks. */
export function buildTimelinePlan({ tasks, now }: { tasks: TaskDto[]; now: Date }): TimelinePlan {
    const from = startOfWeek(now);
    const until = addDays({ date: from, days: DAYS - 1 });
    const rows: TimelineRow[] = [];
    let beyond = 0;
    let undated = 0;

    for (const task of [...tasks].sort((a, b) => compareByTiming({ a, b, now }))) {
        const timing = timingOf({ task, now });

        if (timing.kind === 'none' || timing.kind === 'someday') {
            undated += 1;
            continue;
        }

        if (timing.kind === 'window') {
            rows.push({
                kind: 'window',
                task,
                first: Math.max(0, daysBetween({ from, to: timing.opens })),
                last: Math.min(DAYS - 1, daysBetween({ from, to: timing.closes })),
                opens: timing.opens,
                closes: timing.closes,
            });
            continue;
        }

        const at = daysBetween({ from, to: timing.day });

        if (at >= DAYS) {
            beyond += 1;
            continue;
        }

        const rule = task.due?.recurrence;

        rows.push({
            kind: 'date',
            task,
            // Anything older than the first week is pinned to the edge and labelled late.
            at: Math.max(0, at),
            late: isLate({ task, now }),
            repeats: rule
                ? upcomingDays({ rule, from: timing.day, until })
                      .map((day) => daysBetween({ from, to: day }))
                      .filter((day) => day > Math.max(0, at))
                : [],
        });
    }

    return {
        from,
        weeks: Array.from({ length: TIMELINE_WEEKS }, (_, index) => addDays({ date: from, days: index * 7 })),
        today: daysBetween({ from, to: now }),
        rows,
        beyond,
        undated,
    };
}

/** Where a day starts along the line, as a CSS percentage. */
export function timelineOffset(day: number): string {
    return `${(day / DAYS) * 100}%`;
}
