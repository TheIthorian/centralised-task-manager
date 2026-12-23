type WindowBarProps = {
    /** How much of the window has already passed, from 0 to 1. */
    elapsed: number;
    /** Says the same thing in words, such as "3 days left". */
    label: string;
};

/** How much of a run of days is still open. The words carry the meaning; the bar makes rows comparable. */
export function WindowBar({ elapsed, label }: WindowBarProps): React.JSX.Element {
    const passed = Math.min(1, Math.max(0, elapsed)) * 100;

    return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span aria-hidden="true" className="relative h-[5px] w-11 overflow-hidden rounded-[3px] bg-line">
                <span className="absolute inset-y-0 right-0 rounded-[3px] bg-accent" style={{ left: `${passed}%` }} />
            </span>
            {label}
        </span>
    );
}
