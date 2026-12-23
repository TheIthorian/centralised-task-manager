import { describe, expect, it } from 'vitest';
import i18n from 'i18next';
import { dueOn, makeTask } from '../test-tasks.js';
import { formatDueLabel, formatMinutes } from './format-task.js';

const now = new Date(2026, 4, 12, 17, 0);
const label = (task: ReturnType<typeof makeTask>): ReturnType<typeof formatDueLabel> =>
    formatDueLabel({ task, now, locale: 'en-GB', t: i18n.t });

describe('formatDueLabel', () => {
    it('counts a task due yesterday as late', () => {
        const result = label(makeTask({ id: 'a', ...dueOn('2026-05-11T00:00:00.000Z') }));

        expect(result?.overdue).toBe(true);
        expect(result?.label).toMatch(/1 day late/);
    });

    it('does not treat a task due earlier today as late', () => {
        const result = label(makeTask({ id: 'a', ...dueOn(new Date(2026, 4, 12, 9, 0).toISOString()) }));

        expect(result?.overdue).toBe(false);
        expect(result?.label).toMatch(/^Today, 0?9:00$/);
    });

    it('shows no clock time for a day without one', () => {
        expect(label(makeTask({ id: 'a', ...dueOn('2026-05-13T00:00:00.000Z') }))?.label).toBe('Tomorrow');
    });

    it('says when a window closes and how long is left', () => {
        const result = label(makeTask({ id: 'a', fuzzyDeadline: { type: 'this_week', remindEvery: null } }));

        expect(result?.label).toMatch(/17 May, 5 days left/);
    });

    it('returns nothing when the task has no timing', () => {
        expect(label(makeTask({ id: 'a' }))).toBeUndefined();
    });
});

describe('formatMinutes', () => {
    it.each([
        [45, '45m'],
        [60, '1h'],
        [90, '1h 30m'],
        [2880, '2d'],
    ])('writes %i minutes as %s', (minutes, expected) => {
        expect(formatMinutes({ minutes, t: i18n.t })).toBe(expected);
    });
});
