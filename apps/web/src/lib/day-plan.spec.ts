import { describe, expect, it } from 'vitest';
import { dueOn, makeTask } from '../test-tasks.js';
import { buildDayPlan, snapToSlot } from './day-plan.js';

const now = new Date(2026, 4, 12, 9, 40);
const day = new Date(2026, 4, 12);
const at = (hour: number, minute = 0): string => new Date(2026, 4, 12, hour, minute).toISOString();
const minutes = (amount: number): { duration: { amount: number; unit: 'minute' } } => ({
    duration: { amount, unit: 'minute' },
});

describe('buildDayPlan', () => {
    it('places timed tasks and leaves the rest to be scheduled', () => {
        const plan = buildDayPlan({
            tasks: [
                makeTask({ id: 'timed', ...dueOn(at(11)), ...minutes(60) }),
                makeTask({ id: 'day', ...dueOn('2026-05-12T00:00:00.000Z') }),
                makeTask({ id: 'late', ...dueOn('2026-05-10T00:00:00.000Z') }),
                makeTask({ id: 'window', fuzzyDeadline: { type: 'this_week', remindEvery: null } }),
                makeTask({ id: 'someday', fuzzyDeadline: { type: 'someday', remindEvery: null } }),
            ],
            day,
            now,
        });

        expect(plan.blocks.map((block) => [block.task.id, block.start, block.minutes])).toEqual([['timed', 660, 60]]);
        expect(plan.groups.map((group) => group.key)).toEqual(['late', 'today', 'closesThisWeek', 'someday']);
    });

    it('offers no time that has already gone', () => {
        const plan = buildDayPlan({ tasks: [makeTask({ id: 'a', ...dueOn(at(11)), ...minutes(60) })], day, now });

        expect(plan.gaps[0]).toEqual({ start: 585, minutes: 75 });
        expect(plan.gaps[1]?.start).toBe(720);
    });

    it('sets overlapping tasks side by side', () => {
        const plan = buildDayPlan({
            tasks: [
                makeTask({ id: 'a', ...dueOn(at(11)), ...minutes(60) }),
                makeTask({ id: 'b', ...dueOn(at(11, 30)), ...minutes(60) }),
                makeTask({ id: 'c', ...dueOn(at(14)), ...minutes(30) }),
            ],
            day,
            now,
        });

        expect(plan.blocks.map(({ task, column, columns }) => [task.id, column, columns])).toEqual([
            ['a', 0, 2],
            ['b', 1, 2],
            ['c', 0, 1],
        ]);
    });

    it('stretches to a task outside the usual hours and stops at midnight', () => {
        const plan = buildDayPlan({
            tasks: [
                makeTask({ id: 'early', ...dueOn(at(6, 30)) }),
                makeTask({ id: 'long', ...dueOn(at(23)), ...minutes(180) }),
            ],
            day,
            now,
        });

        expect([plan.from, plan.to]).toEqual([360, 1440]);
        expect(plan.blocks.at(-1)?.minutes).toBe(60);
    });
});

describe('snapToSlot', () => {
    it('lands on a quarter hour inside the day', () => {
        expect(snapToSlot({ minute: 667, from: 540, to: 1140 })).toBe(660);
        expect(snapToSlot({ minute: 100, from: 540, to: 1140 })).toBe(540);
        expect(snapToSlot({ minute: 1139, from: 540, to: 1140 })).toBe(1125);
    });
});
