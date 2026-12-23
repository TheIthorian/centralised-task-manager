import type { TaskDto } from '@ctm/api-client';
import { addDays, compareByTiming, daysBetween, minutesOf, startOfDay, timingOf } from './task-timing.js';

export type WeekDay = { day: Date; tasks: TaskDto[]; minutes: number };

/** A task that can be done on any of several days, as columns 0 to 6 of the week. */
export type WeekWindow = {
    task: TaskDto;
    first: number;
    last: number;
    closes: Date;
    /** The window goes on after Sunday. */
    continues: boolean;
};

export type WeekPlan = { days: WeekDay[]; windows: WeekWindow[] };

/** Places tasks on the days of a week, and windows across the days still open to them. */
export function buildWeekPlan({ tasks, monday, now }: { tasks: TaskDto[]; monday: Date; now: Date }): WeekPlan {
    const sorted = [...tasks].sort((a, b) => compareByTiming({ a, b, now }));

    const days = Array.from({ length: 7 }, (_, index): WeekDay => {
        const day = addDays({ date: monday, days: index });
        const onDay = sorted.filter((task) => {
            const timing = timingOf({ task, now });

            return (timing.kind === 'day' || timing.kind === 'time') && timing.day.getTime() === day.getTime();
        });

        return {
            day,
            tasks: onDay,
            minutes: onDay.reduce((sum, task) => sum + (task.duration ? minutesOf(task) : 0), 0),
        };
    });

    const windows = sorted.flatMap((task): WeekWindow[] => {
        const timing = timingOf({ task, now });

        if (timing.kind !== 'window') return [];

        // Days already gone are not on offer, so a bar starts today at the earliest.
        const opens = timing.opens > startOfDay(now) ? timing.opens : startOfDay(now);
        const first = Math.max(0, daysBetween({ from: monday, to: opens }));
        const end = daysBetween({ from: monday, to: timing.closes });

        if (first > 6 || end < first) return [];

        return [{ task, first, last: Math.min(6, end), closes: timing.closes, continues: end > 6 }];
    });

    return { days, windows };
}
