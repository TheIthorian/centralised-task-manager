import { describe, expect, it } from 'vitest';
import { dueOn, makeTask } from '../test-tasks.js';
import { Repeat, repeatOf, ruleFor, upcomingDays } from './recurrence.js';
import { sliceOf, SortDirection, SortKey, sortTasks } from './task-slices.js';
import { toDateKey } from './task-timing.js';
import { buildTimelinePlan } from './timeline-plan.js';
import { buildWeekPlan } from './week-plan.js';

/** A Tuesday. */
const now = new Date(2026, 4, 12, 10, 0);
const monday = new Date(2026, 4, 11);
const month = makeTask({ id: 'month', fuzzyDeadline: { type: 'this_month', remindEvery: null } });

describe('buildWeekPlan', () => {
    it('puts a dated task on its day', () => {
        const { days } = buildWeekPlan({
            tasks: [makeTask({ id: 'a', ...dueOn('2026-05-14T00:00:00.000Z') })],
            monday,
            now,
        });

        expect(days.map((day) => day.tasks.length)).toEqual([0, 0, 0, 1, 0, 0, 0]);
    });

    it('starts a window today and says when it runs past Sunday', () => {
        expect(buildWeekPlan({ tasks: [month], monday, now }).windows[0]).toMatchObject({
            first: 1,
            last: 6,
            continues: true,
        });
    });

    it('drops a window from weeks it does not reach', () => {
        expect(buildWeekPlan({ tasks: [month], monday: new Date(2026, 5, 1), now }).windows).toEqual([]);
        expect(buildWeekPlan({ tasks: [month], monday: new Date(2026, 4, 4), now }).windows).toEqual([]);
    });
});

describe('buildTimelinePlan', () => {
    it('draws dates and windows, and counts what it leaves out', () => {
        const plan = buildTimelinePlan({
            tasks: [
                month,
                makeTask({ id: 'soon', ...dueOn('2026-05-20T00:00:00.000Z') }),
                makeTask({ id: 'old', ...dueOn('2026-01-01T00:00:00.000Z') }),
                makeTask({ id: 'far', ...dueOn('2027-01-01T00:00:00.000Z') }),
                makeTask({ id: 'none' }),
            ],
            now,
        });

        expect(plan.rows.map((row) => row.task.id)).toEqual(['old', 'soon', 'month']);
        expect(plan.rows[0]).toMatchObject({ at: 0, late: true });
        expect([plan.beyond, plan.undated]).toEqual([1, 1]);
    });

    it('marks the later days of a repeat', () => {
        const plan = buildTimelinePlan({
            tasks: [makeTask({ id: 'a', ...dueOn('2026-05-12T00:00:00.000Z', 'FREQ=WEEKLY;INTERVAL=2') })],
            now,
        });

        expect(plan.rows[0]).toMatchObject({ at: 1, repeats: [15, 29, 43] });
    });
});

describe('recurrence', () => {
    it('keeps a rule it has no option for', () => {
        const original = 'FREQ=MONTHLY;BYMONTHDAY=3';

        expect(repeatOf(original)).toBe(Repeat.Custom);
        expect(ruleFor({ repeat: Repeat.Custom, original })).toBe(original);
        expect(ruleFor({ repeat: Repeat.None, original })).toBeUndefined();
    });

    it('skips months without the day', () => {
        const days = upcomingDays({
            rule: 'FREQ=MONTHLY',
            from: new Date(2026, 0, 31),
            until: new Date(2026, 4, 31),
        });

        expect(days.map(toDateKey)).toEqual(['2026-03-31', '2026-05-31']);
    });
});

describe('task slices', () => {
    const late = makeTask({ id: 'late', ...dueOn('2026-05-01T00:00:00.000Z'), priority: 3 });
    const next = makeTask({ id: 'next', ...dueOn('2026-05-13T00:00:00.000Z'), priority: 1 });

    it('counts late tasks as today and leaves undated ones out', () => {
        const tasks = [late, next, month];

        expect(sliceOf({ tasks, filter: 'today', now })).toEqual([late]);
        expect(sliceOf({ tasks, filter: 'upcoming', now })).toEqual([next]);
    });

    it('sorts by a column either way', () => {
        const sort = { key: SortKey.Priority, direction: SortDirection.Ascending };

        expect(sortTasks({ tasks: [late, next, month], sort, now }).map((task) => task.id)).toEqual([
            'next',
            'late',
            'month',
        ]);
    });
});
