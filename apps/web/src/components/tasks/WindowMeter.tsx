import { useTranslation } from 'react-i18next';
import { addDays, daysBetween } from '../../lib/task-timing.js';
import { formatDay, formatDaysLeft } from '../../lib/format-task.js';

type WindowMeterProps = { opens: Date; closes: Date; now: Date };

/** A window drawn to scale with today marked on it. */
export function WindowMeter({ opens, closes, now }: WindowMeterProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const locale = i18n.language;
    const first = addDays({ date: opens, days: -1 });
    const days = daysBetween({ from: first, to: closes }) + 2;
    const percentOf = (count: number): string => `${(count / days) * 100}%`;

    return (
        <div className="flex flex-col gap-2 rounded-ctm bg-nav-bg px-3 py-2.5">
            <span className="text-[13px] font-semibold text-fg">{formatDaysLeft({ closes, now, t })}</span>
            <span aria-hidden="true" className="relative h-4">
                <span className="absolute inset-x-0 top-[7px] h-0.5 bg-line" />
                <span
                    className="absolute top-[3px] h-2.5 rounded-full border border-window-line bg-window"
                    style={{ left: percentOf(1), right: percentOf(1) }}
                />
                <span
                    className="absolute inset-y-0 w-0.5 bg-warn"
                    style={{ left: percentOf(daysBetween({ from: first, to: now }) + 0.5) }}
                />
            </span>
            <span className="flex justify-between text-[13px] text-muted">
                <span>{formatDay({ date: opens, locale })}</span>
                <span>{formatDay({ date: closes, locale })}</span>
            </span>
        </div>
    );
}
