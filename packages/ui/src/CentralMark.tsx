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
            viewBox="0 0 32 32"
            role={label ? 'img' : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
            focusable="false"
            className="shrink-0"
        >
            <rect width="32" height="32" rx="7.5" className="fill-primary" />
            <path
                d="M22.4 10.25a8.6 8.6 0 1 0 0 11.5"
                fill="none"
                stroke="#fff"
                strokeWidth="4"
                strokeLinecap="round"
            />
            <circle cx="16" cy="16" r="2.9" fill="#fff" />
        </svg>
    );
}
