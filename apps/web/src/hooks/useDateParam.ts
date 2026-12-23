import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { dayFromKey, startOfDay, toDateKey } from '../lib/task-timing.js';

const PARAM = 'date';

type DateParam = { date: Date; setDate: (date: Date | null) => void };

/** The day a dated view is showing, kept in the URL. Without one, or with a bad one, it is today. */
export function useDateParam(now: Date): DateParam {
    const [params, setParams] = useSearchParams();
    const raw = params.get(PARAM) ?? '';
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? dayFromKey(raw) : null;
    const today = startOfDay(now);

    const setDate = useCallback(
        (date: Date | null): void => {
            setParams(
                (current) => {
                    const next = new URLSearchParams(current);

                    if (date) next.set(PARAM, toDateKey(date));
                    else next.delete(PARAM);

                    return next;
                },
                { replace: true },
            );
        },
        [setParams],
    );

    return { date: parsed ?? today, setDate };
}
