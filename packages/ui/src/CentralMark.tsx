type CentralMarkProps = {
    size?: number;
    /** Set where the mark stands alone. Beside its own name it stays decorative. */
    label?: string;
};

/** The product mark, used wherever a task's source is Central itself. */
export function CentralMark({ size = 14, label }: CentralMarkProps): React.JSX.Element {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            role={label ? 'img' : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
            focusable="false"
            className="shrink-0"
        >
            <rect width="16" height="16" rx="4" className="fill-primary" />
            <path
                d="M4.5 8.2l2.4 2.4 4.6-5"
                fill="none"
                stroke="#fff"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}
