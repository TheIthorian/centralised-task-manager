import type { FuzzyDeadlineInfo, TaskDto } from '@ctm/api-client';
import { Repeat, repeatOf, ruleFor } from '../../../lib/recurrence.js';
import { timingOf, toDateKey, toDateOnlyIso, dayFromKey } from '../../../lib/task-timing.js';
import type { NewTiming } from '../../../workspace/useTaskActions.js';

/** How a task is pinned down. `None` is only a starting point: a saved choice cannot go back to it. */
export enum TimingMode {
    None = 'none',
    Date = 'date',
    Window = 'window',
    Someday = 'someday',
}

export type WindowType = Exclude<FuzzyDeadlineInfo['type'], 'someday'>;

/** The reminder cadence, with `none` standing in for an absent one so a select has a value. */
export type Nudge = 'none' | 'daily' | 'weekly';

export type TimingForm = {
    mode: TimingMode;
    /** YYYY-MM-DD, or empty. */
    date: string;
    /** HH:MM, or empty for a day with no time. */
    time: string;
    repeat: Repeat;
    window: WindowType;
    nudge: Nudge;
};

/** The form's starting values for a task. */
export function timingFormOf({ task, now }: { task: TaskDto; now: Date }): TimingForm {
    const timing = timingOf({ task, now });
    const fuzzy = task.fuzzyDeadline;
    const base: TimingForm = {
        mode: TimingMode.None,
        date: '',
        time: '',
        repeat: repeatOf(task.due?.recurrence),
        window: fuzzy?.type === 'this_month' ? 'this_month' : 'this_week',
        nudge: fuzzy?.remindEvery ?? 'none',
    };

    if (timing.kind === 'day') return { ...base, mode: TimingMode.Date, date: toDateKey(timing.day) };
    if (timing.kind === 'window') return { ...base, mode: TimingMode.Window };
    if (timing.kind === 'someday') return { ...base, mode: TimingMode.Someday };

    if (timing.kind === 'time') {
        return { ...base, mode: TimingMode.Date, date: toDateKey(timing.start), time: clockValue(timing.start) };
    }

    return base;
}

/** What to send for the form, or nothing when it describes no timing. */
export function newTimingOf({ form, original }: { form: TimingForm; original?: string | null }): NewTiming | undefined {
    if (form.mode === TimingMode.None) return undefined;

    if (form.mode === TimingMode.Date) {
        if (!form.date) return undefined;

        return {
            kind: 'due',
            date: dueIso({ date: form.date, time: form.time }),
            recurrence: ruleFor({ repeat: form.repeat, original }),
        };
    }

    return {
        kind: 'fuzzy',
        fuzzy: {
            type: form.mode === TimingMode.Someday ? 'someday' : form.window,
            remindEvery: form.nudge === 'none' ? undefined : form.nudge,
        },
    };
}

/** An instant for a local day and optional time. */
export function dueIso({ date, time }: { date: string; time: string }): string {
    const day = dayFromKey(date);

    if (!time) return toDateOnlyIso(day);

    const [hours = 0, minutes = 0] = time.split(':').map(Number);

    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).toISOString();
}

function clockValue(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
