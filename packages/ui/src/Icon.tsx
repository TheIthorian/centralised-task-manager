const PATHS = {
    day: 'M4 3h8a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V4.5A1.5 1.5 0 0 1 4 3zM2.5 6.5h11M5.5 1.5v3M10.5 1.5v3M5 9.5h6',
    week: 'M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3zM6 3v10M10 3v10',
    timeline: 'M2 4h5M5 8h6M9 12h5',
    list: 'M5.5 4H14M5.5 8H14M5.5 12H14M2 4h.5M2 8h.5M2 12h.5',
    settings:
        'M2 4.5h6M12 4.5h2M2 11.5h2M8 11.5h6M10 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 13.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    bell: 'M4 7a4 4 0 1 1 8 0c0 3 1.5 4 1.5 4h-11S4 10 4 7M6.5 13.5a1.6 1.6 0 0 0 3 0',
    search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.7 10.7L14 14',
    plus: 'M8 3v10M3 8h10',
    close: 'M4 4l8 8M12 4l-8 8',
    back: 'M10 3L5 8l5 5',
    forward: 'M6 3l5 5-5 5',
    expand: 'M3 6l5 5 5-5',
    repeat: 'M3 7V6a2 2 0 0 1 2-2h8M11 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H3M5 14l-2-2 2-2',
    link: 'M6.5 9.5l3-3M7 4.5l1.5-1.5a3 3 0 0 1 4.5 4.5L11.5 9M9 11.5L7.5 13A3 3 0 0 1 3 8.5L4.5 7',
    apps: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM11.5 9v5M9 11.5h5',
    appearance: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 2v12M8 5h4.5M8 8h6M8 11h4.5',
    account: 'M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 14c0-2.5 2-4 5-4s5 1.5 5 4',
    calendar:
        'M4 3h8a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V4.5A1.5 1.5 0 0 1 4 3zM2.5 6.5h11M5.5 1.5v3M10.5 1.5v3',
} as const;

export type IconName = keyof typeof PATHS;

type IconProps = {
    name: IconName;
    size?: number;
    className?: string;
};

/** One stroke weight for every interface mark. Decorative: the control around it carries the name. */
export function Icon({ name, size = 16, className }: IconProps): React.JSX.Element {
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`shrink-0 ${className ?? ''}`.trim()}
        >
            <path d={PATHS[name]} />
        </svg>
    );
}
