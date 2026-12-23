import type { TaskDto, TaskFilter } from '@ctm/api-client';
import { compareByTiming, daysBetween, minutesOf, timingOf } from './task-timing.js';

/** Columns the task table can be ordered by. */
export enum SortKey {
    Title = 'title',
    Due = 'due',
    Length = 'length',
    Priority = 'priority',
    Source = 'source',
}

/** Which way a column runs. */
export enum SortDirection {
    Ascending = 'ascending',
    Descending = 'descending',
}

export type Sort = { key: SortKey; direction: SortDirection };

const NO_PRIORITY = 5;

/** Open tasks in a slice. Today takes in anything late; upcoming is everything dated after today. */
export function sliceOf({ tasks, filter, now }: { tasks: TaskDto[]; filter: TaskFilter; now: Date }): TaskDto[] {
    if (filter !== 'today' && filter !== 'upcoming') return tasks;

    return tasks.filter((task) => {
        const timing = timingOf({ task, now });

        if (timing.kind !== 'day' && timing.kind !== 'time') return false;

        return daysBetween({ from: now, to: timing.day }) > 0 === (filter === 'upcoming');
    });
}

/** Tasks whose title or notes contain the text. */
export function searchTasks({ tasks, text }: { tasks: TaskDto[]; text: string }): TaskDto[] {
    const term = text.trim().toLowerCase();

    if (!term) return tasks;

    return tasks.filter((task) => `${task.title} ${task.description ?? ''}`.toLowerCase().includes(term));
}

/** A sorted copy. Ties, and tasks missing the value, fall back to when they are due. */
export function sortTasks({ tasks, sort, now }: { tasks: TaskDto[]; sort: Sort; now: Date }): TaskDto[] {
    const sign = sort.direction === SortDirection.Ascending ? 1 : -1;

    return [...tasks].sort((a, b) => sign * compareBy({ a, b, key: sort.key, now }) || compareByTiming({ a, b, now }));
}

function compareBy({ a, b, key, now }: { a: TaskDto; b: TaskDto; key: SortKey; now: Date }): number {
    if (key === SortKey.Title) return a.title.localeCompare(b.title);
    if (key === SortKey.Source) return a.source.localeCompare(b.source);
    if (key === SortKey.Priority) return (a.priority ?? NO_PRIORITY) - (b.priority ?? NO_PRIORITY);
    if (key === SortKey.Length) return lengthOf(a) - lengthOf(b);

    return compareByTiming({ a, b, now });
}

function lengthOf(task: TaskDto): number {
    return task.duration ? minutesOf(task) : 0;
}
