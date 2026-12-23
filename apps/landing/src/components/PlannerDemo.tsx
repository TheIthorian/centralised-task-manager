import { useState } from 'react';
import type React from 'react';
import clsx from 'clsx';
import { BrandIcon, type BrandKey } from '@ctm/ui';
import copy from '../copy.json';
import { fill } from './fill';

type DemoTask = {
    id: keyof typeof copy.planner.tasks;
    brand: BrandKey;
    minutes: number;
    /** Minutes after midnight, or null while it has no time. */
    start: number | null;
    timing?: keyof typeof copy.planner.timing;
};

type Gap = { start: number; minutes: number };

const HOUR_PX = 64;
const DAY_START = 9 * 60;
const DAY_END = 16 * 60;
const SHORTEST_GAP = 30;
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

const BRAND_NAMES: Partial<Record<BrandKey, string>> = {
    google_tasks: 'Google Tasks',
    notion: 'Notion',
    todoist: 'Todoist',
};

const TASKS: DemoTask[] = [
    { id: 'quote', brand: 'notion', minutes: 45, start: 600 },
    { id: 'dentist', brand: 'google_tasks', minutes: 30, start: 690 },
    { id: 'talk', brand: 'notion', minutes: 90, start: 840 },
    { id: 'insurance', brand: 'todoist', minutes: 30, start: null, timing: 'late' },
    { id: 'paper', brand: 'google_tasks', minutes: 30, start: null, timing: 'today' },
    { id: 'backup', brand: 'todoist', minutes: 30, start: null, timing: 'week' },
    { id: 'paint', brand: 'google_tasks', minutes: 45, start: null, timing: 'week' },
    { id: 'trip', brand: 'notion', minutes: 60, start: null, timing: 'month' },
];

/** A working piece of the Day view: pick a task, then a free slot. */
export default function PlannerDemo(): React.ReactElement {
    const [tasks, setTasks] = useState(TASKS);
    const [selectedId, setSelectedId] = useState<DemoTask['id'] | null>(null);

    const placed = tasks.flatMap((task) => (task.start === null ? [] : [{ ...task, start: task.start }]));
    const loose = tasks.filter((task) => task.start === null);
    const selected = loose.find((task) => task.id === selectedId);
    const busy = placed.reduce((total, task) => total + task.minutes, 0);
    const slots = selected ? gapsBetween(placed).filter((gap) => gap.minutes >= selected.minutes) : [];

    const hint = selected ? (slots.length > 0 ? copy.planner.pickSlot : copy.planner.noSlot) : copy.planner.pickTask;

    const place = (start: number): void => {
        setTasks(tasks.map((task) => (task.id === selectedId ? { ...task, start } : task)));
        setSelectedId(null);
    };

    return (
        <section
            aria-label={copy.planner.label}
            className="overflow-hidden rounded-overlay border border-line bg-bg shadow-[0_24px_48px_-24px_rgb(20_28_40/0.22)]"
        >
            <div className="flex flex-wrap items-baseline gap-x-3.5 border-b border-hair px-5 py-3.5">
                <h2 className="text-[17px] font-semibold tracking-tight">{copy.planner.date}</h2>
                <p aria-live="polite" className="text-sm text-muted">
                    {fill({
                        text: copy.planner.summary,
                        values: {
                            scheduled: placed.length,
                            busy: length(busy),
                            free: length(DAY_END - DAY_START - busy),
                        },
                    })}
                </p>
            </div>
            <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                <div className="border-b border-hair px-3 py-4 md:border-r md:border-b-0">
                    <h3 className="px-2 text-sm font-semibold">{copy.planner.unscheduled}</h3>
                    {loose.length > 0 ? (
                        <>
                            <p aria-live="polite" className="px-2 pt-0.5 pb-2.5 text-[13px] text-muted">
                                {hint}
                            </p>
                            <ul>
                                {loose.map((task) => (
                                    <li key={task.id}>
                                        <button
                                            type="button"
                                            aria-pressed={task.id === selectedId}
                                            onClick={() => setSelectedId(task.id === selectedId ? null : task.id)}
                                            className={clsx(
                                                'flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-ctm border px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                                                task.id === selectedId
                                                    ? 'border-accent bg-selected'
                                                    : 'border-transparent hover:bg-nav-bg',
                                            )}
                                        >
                                            <Source brand={task.brand} size={16} />
                                            <span className="min-w-0 flex-1 leading-snug">
                                                <span className="block text-sm">{copy.planner.tasks[task.id]}</span>
                                                {task.timing && (
                                                    <span
                                                        className={clsx(
                                                            'block text-xs',
                                                            task.timing === 'late' ? 'text-warn' : 'text-muted',
                                                        )}
                                                    >
                                                        {copy.planner.timing[task.timing]}
                                                    </span>
                                                )}
                                            </span>
                                            <span className="text-[13px] text-muted">{length(task.minutes)}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : (
                        <p className="px-2 pt-2 text-sm">{copy.planner.allPlaced}</p>
                    )}
                    {loose.length < TASKS.filter((task) => task.start === null).length && (
                        <button
                            type="button"
                            onClick={() => {
                                setTasks(TASKS);
                                setSelectedId(null);
                            }}
                            className="mx-2 min-h-11 cursor-pointer text-sm font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                            {copy.planner.reset}
                        </button>
                    )}
                </div>
                <div className="py-6 pr-4 pl-2">
                    <h3 className="sr-only">{copy.planner.schedule}</h3>
                    <div className="relative" style={{ height: topOf(DAY_END) + 10 }}>
                        {HOURS.map((hour) => (
                            <div
                                key={hour}
                                aria-hidden="true"
                                className="absolute inset-x-0 flex h-0 items-center gap-2.5"
                                style={{ top: topOf(hour * 60) }}
                            >
                                <span className="w-[42px] text-right text-xs text-muted tabular-nums">{hour}:00</span>
                                <span className="h-px flex-1 bg-hair" />
                            </div>
                        ))}
                        {placed.map((task) => (
                            <div
                                key={task.id}
                                className="absolute right-0 left-[52px] flex items-start gap-2.5 overflow-hidden rounded-ctm border border-block-line bg-block px-2.5 py-1 text-sm leading-5"
                                style={{ top: topOf(task.start) + 1, height: heightOf(task.minutes) - 2 }}
                            >
                                <span className="min-w-0 flex-1 truncate font-medium">
                                    {copy.planner.tasks[task.id]}
                                </span>
                                <span className="shrink-0 text-[13px] text-muted tabular-nums">
                                    {fill({
                                        text: copy.planner.range,
                                        values: { start: clock(task.start), end: clock(task.start + task.minutes) },
                                    })}
                                </span>
                                <span className="mt-[3px] flex shrink-0">
                                    <Source brand={task.brand} size={14} />
                                </span>
                            </div>
                        ))}
                        {slots.map((gap) => (
                            <button
                                key={gap.start}
                                type="button"
                                onClick={() => place(gap.start)}
                                className="absolute right-0 left-[52px] cursor-pointer rounded-ctm border border-dashed border-accent bg-selected px-3 text-left text-[13px] font-medium text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                style={{ top: topOf(gap.start) + 2, height: heightOf(gap.minutes) - 4 }}
                            >
                                {fill({ text: copy.planner.slot, values: { time: clock(gap.start) } })}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}

/** The mark is decorative to a screen reader, so the name goes beside it. */
function Source({ brand, size }: { brand: BrandKey; size: number }): React.ReactElement {
    return (
        <>
            <BrandIcon brand={brand} size={size} />
            <span className="sr-only">{BRAND_NAMES[brand]}</span>
        </>
    );
}

function gapsBetween(placed: { start: number; minutes: number }[]): Gap[] {
    const gaps: Gap[] = [];
    let cursor = DAY_START;

    for (const task of [...[...placed].sort((a, b) => a.start - b.start), { start: DAY_END, minutes: 0 }]) {
        if (task.start - cursor >= SHORTEST_GAP) gaps.push({ start: cursor, minutes: task.start - cursor });

        cursor = Math.max(cursor, task.start + task.minutes);
    }

    return gaps;
}

function topOf(minute: number): number {
    return heightOf(minute - DAY_START);
}

function heightOf(minutes: number): number {
    return (minutes / 60) * HOUR_PX;
}

function clock(minute: number): string {
    return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;
}

function length(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    return [hours > 0 && `${hours}h`, (rest > 0 || hours === 0) && `${rest}m`].filter(Boolean).join(' ');
}
