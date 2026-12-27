import type { DueDate } from './types.js';

/** Central stores a day without a time as midnight UTC. */
export function isDateOnly(date: Date): boolean {
    return date.getTime() % (24 * 60 * 60 * 1000) === 0;
}

/** The calendar day, as YYYY-MM-DD. */
export function toDateString(date: Date): string {
    return date.toISOString().slice(0, 10);
}

/** A due date in the form providers accept: a bare day, or an instant when it has a time. */
export function toDueString({ date }: Pick<DueDate, 'date'>): string {
    return isDateOnly(date) ? toDateString(date) : date.toISOString();
}

/** The same day with its time of day removed. */
export function truncateToDay(date: Date): Date {
    return new Date(toDateString(date));
}
