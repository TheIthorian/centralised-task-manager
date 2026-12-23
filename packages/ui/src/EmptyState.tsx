type EmptyStateProps = {
    title: string;
    body: string;
    action?: React.ReactNode;
};

/** Empty copy is written per filter, never shared, so both lines are always passed in. */
export function EmptyState({ title, body, action }: EmptyStateProps): React.JSX.Element {
    return (
        <div className="flex flex-col items-start gap-1.5 px-3 py-8">
            <strong className="text-[15px] font-semibold text-fg">{title}</strong>
            <span className="max-w-[52ch] text-sm text-muted">{body}</span>
            {action}
        </div>
    );
}
