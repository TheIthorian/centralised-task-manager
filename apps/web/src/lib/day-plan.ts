import type { TaskDto } from '@ctm/api-client';
import { compareByTiming, isLate, minutesOf, startOfDay, startOfWeek, addDays, timingOf } from './task-timing.js';

/** A task drawn on the day, in minutes from midnight. Overlapping tasks share the width. */
export type DayBlock = {
    task: TaskDto;
    start: number;
    minutes: number;
    column: number;
    columns: number;
};

/** A stretch of the day with nothing in it. */
export type DayGap = { start: number; minutes: number };

export type UnscheduledGroupKey = 'late' | 'today' | 'closesThisWeek' | 'closesLater' | 'later' | 'none' | 'someday';

export type UnscheduledGroup = { key: UnscheduledGroupKey; tasks: TaskDto[] };

export type DayPlan = {
    blocks: DayBlock[];
    gaps: DayGap[];
    groups: UnscheduledGroup[];
    /** First and last minute drawn. Grows to fit anything placed outside the usual hours. */
    from: number;
    to: number;
    plannedMinutes: number;
    freeMinutes: number;
};

export const SLOT_MINUTES = 15;

const DAY_START = 9 * 60;
const DAY_END = 19 * 60;
const MIN_GAP = 30;

const GROUP_ORDER: UnscheduledGroupKey[] = [
    'late',
    'today',
    'closesThisWeek',
    'closesLater',
    'later',
    'none',
    'someday',
];

/** Splits open tasks into what has a time on this day and what still needs one. */
export function buildDayPlan({ tasks, day, now }: { tasks: TaskDto[]; day: Date; now: Date }): DayPlan {
    const placed = tasks.filter((task) => isPlacedOn({ task, day, now }));
    const isToday = startOfDay(now).getTime() === day.getTime();
    const nowMinute = isToday ? now.getHours() * 60 + now.getMinutes() : 0;
    const blocks = layOut(placed.map((task) => ({ task, start: startMinute(task), minutes: minutesWithinDay(task) })));

    const starts = blocks.map((block) => block.start);
    const ends = blocks.map((block) => block.start + block.minutes);
    const from = Math.floor(Math.min(DAY_START, isToday ? nowMinute : DAY_START, ...starts) / 60) * 60;
    const to = Math.min(24 * 60, Math.ceil(Math.max(DAY_END, isToday ? nowMinute : 0, ...ends) / 60) * 60);

    const gaps = findGaps({ blocks, from: isToday ? Math.max(from, roundUp(nowMinute)) : from, to });

    return {
        blocks,
        gaps,
        groups: groupUnscheduled({ tasks: tasks.filter((task) => !placed.includes(task)), day, now }),
        from,
        to,
        plannedMinutes: blocks.reduce((sum, block) => sum + block.minutes, 0),
        freeMinutes: gaps.reduce((sum, gap) => sum + gap.minutes, 0),
    };
}

/** Where a task dropped at a minute should start: on a quarter hour, inside the day. */
export function snapToSlot({ minute, from, to }: { minute: number; from: number; to: number }): number {
    const snapped = Math.floor(minute / SLOT_MINUTES) * SLOT_MINUTES;

    return Math.min(Math.max(snapped, from), to - SLOT_MINUTES);
}

function isPlacedOn({ task, day, now }: { task: TaskDto; day: Date; now: Date }): boolean {
    const timing = timingOf({ task, now });

    return timing.kind === 'time' && timing.day.getTime() === day.getTime();
}

function startMinute(task: TaskDto): number {
    const start = new Date(task.due?.date ?? 0);

    return start.getHours() * 60 + start.getMinutes();
}

/** A task that runs past midnight is drawn to the end of the day it starts on. */
function minutesWithinDay(task: TaskDto): number {
    return Math.min(minutesOf(task), 24 * 60 - startMinute(task));
}

/** Gives each run of overlapping tasks enough columns that none hides another. */
function layOut(items: Pick<DayBlock, 'task' | 'start' | 'minutes'>[]): DayBlock[] {
    const sorted = [...items].sort((a, b) => a.start - b.start || b.minutes - a.minutes);
    const blocks: DayBlock[] = [];
    let run: DayBlock[] = [];
    let runEnd = -1;

    const closeRun = (): void => {
        const columns = Math.max(0, ...run.map((block) => block.column + 1));

        for (const block of run) block.columns = columns;

        blocks.push(...run);
        run = [];
    };

    for (const item of sorted) {
        if (item.start >= runEnd) closeRun();

        const taken = new Set(
            run.filter((block) => block.start + block.minutes > item.start).map((block) => block.column),
        );
        let column = 0;

        while (taken.has(column)) column += 1;

        run.push({ ...item, column, columns: 1 });
        runEnd = Math.max(runEnd, item.start + item.minutes);
    }

    closeRun();

    return blocks;
}

function findGaps({ blocks, from, to }: { blocks: DayBlock[]; from: number; to: number }): DayGap[] {
    const gaps: DayGap[] = [];
    let cursor = from;

    for (const block of blocks) {
        if (block.start - cursor >= MIN_GAP) gaps.push({ start: cursor, minutes: block.start - cursor });

        cursor = Math.max(cursor, roundUp(block.start + block.minutes));
    }

    if (to - cursor >= MIN_GAP) gaps.push({ start: cursor, minutes: to - cursor });

    return gaps;
}

function groupUnscheduled({ tasks, day, now }: { tasks: TaskDto[]; day: Date; now: Date }): UnscheduledGroup[] {
    const byKey = new Map<UnscheduledGroupKey, TaskDto[]>();

    for (const task of [...tasks].sort((a, b) => compareByTiming({ a, b, now }))) {
        const key = groupOf({ task, day, now });

        byKey.set(key, [...(byKey.get(key) ?? []), task]);
    }

    return GROUP_ORDER.flatMap((key) => {
        const group = byKey.get(key);

        return group ? [{ key, tasks: group }] : [];
    });
}

function groupOf({ task, day, now }: { task: TaskDto; day: Date; now: Date }): UnscheduledGroupKey {
    if (isLate({ task, now })) return 'late';

    const timing = timingOf({ task, now });

    if (timing.kind === 'window') {
        return timing.closes < addDays({ date: startOfWeek(now), days: 7 }) ? 'closesThisWeek' : 'closesLater';
    }

    if (timing.kind === 'day' && timing.day.getTime() === day.getTime()) return 'today';
    if (timing.kind === 'day' || timing.kind === 'time') return 'later';

    return timing.kind;
}

function roundUp(minute: number): number {
    return Math.ceil(minute / SLOT_MINUTES) * SLOT_MINUTES;
}
