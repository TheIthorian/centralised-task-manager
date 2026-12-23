type TaskGroupProps = {
    heading: string;
    count: number;
    emptyBody: string;
    children?: React.ReactNode;
};

/** A due-state group: heading, count, and its own empty sentence. */
export function TaskGroup({ heading, count, emptyBody, children }: TaskGroupProps): React.JSX.Element {
    return (
        <section className="flex flex-col gap-1.5">
            <header className="flex items-center gap-2 px-3 pt-1 text-[13px] font-semibold text-fg">
                <span>{heading}</span>
                <span className="font-normal tabular-nums text-muted">{count}</span>
            </header>
            {count === 0 ? (
                <p className="px-3 py-2 text-[13px] text-muted">{emptyBody}</p>
            ) : (
                <div className="border-t border-hair">{children}</div>
            )}
        </section>
    );
}
