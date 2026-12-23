import { useState } from 'react';
import type React from 'react';
import clsx from 'clsx';
import copy from '../copy.json';

type Choice = 'week' | 'month' | 'someday';

const CHOICES: Choice[] = ['week', 'month', 'someday'];
const RESULTS: Record<Choice, string> = {
    week: copy.windows.demo.weekResult,
    month: copy.windows.demo.monthResult,
    someday: copy.windows.demo.somedayResult,
};

/** The track covers four weeks from Monday 4 May. Positions are days from its left edge. */
const TRACK_DAYS = 28;
const TODAY = 10;
const WEEK_MARKS = ['4 May', '11 May', '18 May', '25 May'];
const SPANS: Record<Choice, { from: number; days: number } | null> = {
    week: { from: 7, days: 7 },
    month: { from: 0, days: 28 },
    someday: null,
};

/** Shows what each kind of window means for one task. */
export default function WindowDemo(): React.ReactElement {
    const [choice, setChoice] = useState<Choice>('week');
    const span = SPANS[choice];

    return (
        <div className="flex flex-col gap-5 rounded-overlay border border-line bg-bg p-5 md:p-7">
            <h3 className="text-lg font-semibold tracking-tight">{copy.windows.demo.task}</h3>
            <div aria-hidden="true">
                <div className="grid grid-cols-4 text-xs text-muted">
                    {WEEK_MARKS.map((mark) => (
                        <span key={mark} className="border-l border-hair pb-2 pl-1.5">
                            {mark}
                        </span>
                    ))}
                </div>
                <div className="relative grid h-14 grid-cols-4">
                    {WEEK_MARKS.map((mark) => (
                        <span key={mark} className="border-l border-hair" />
                    ))}
                    {span && (
                        <span
                            className="absolute top-4 h-6 rounded-full border border-window-line bg-window motion-safe:transition-[left,width] motion-safe:duration-300"
                            style={{ left: share(span.from), width: share(span.days) }}
                        />
                    )}
                    <span className="absolute inset-y-1 w-0.5 bg-warn" style={{ left: share(TODAY + 0.5) }} />
                </div>
                <p className="text-xs text-warn" style={{ paddingLeft: share(TODAY) }}>
                    {copy.windows.demo.today}
                </p>
            </div>
            <fieldset>
                <legend className="pb-2 text-[15px] font-medium">{copy.windows.demo.question}</legend>
                <div className="flex gap-1.5">
                    {CHOICES.map((value) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={choice === value}
                            onClick={() => setChoice(value)}
                            className={clsx(
                                'min-h-11 flex-1 cursor-pointer rounded-ctm border px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                                choice === value
                                    ? 'border-transparent bg-primary text-primary-fg'
                                    : 'border-line hover:bg-nav-bg',
                            )}
                        >
                            {copy.windows.demo[value]}
                        </button>
                    ))}
                </div>
            </fieldset>
            <p aria-live="polite" className="min-h-[3em] text-[15px]">
                {RESULTS[choice]}
            </p>
        </div>
    );
}

function share(days: number): string {
    return `${(days / TRACK_DAYS) * 100}%`;
}
