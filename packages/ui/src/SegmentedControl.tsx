import clsx from 'clsx';

type Option<T extends string> = {
    value: T;
    label: string;
};

type SegmentedControlProps<T extends string> = {
    label: string;
    options: Option<T>[];
    value: T;
    onChange: (value: T) => void;
};

/** Single-select strip built on radio inputs, so arrow keys and grouping come for free. */
export function SegmentedControl<T extends string>({
    label,
    options,
    value,
    onChange,
}: SegmentedControlProps<T>): React.JSX.Element {
    return (
        <fieldset
            role="radiogroup"
            aria-label={label}
            className="inline-flex max-w-full gap-0.5 rounded-[8px] bg-nav-on-bg p-[3px]"
        >
            {options.map((option) => (
                <label
                    key={option.value}
                    className={clsx(
                        'inline-flex h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-[6px] px-3 text-[13px] font-medium md:h-[30px]',
                        'transition-colors duration-press',
                        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-2px] has-[:focus-visible]:outline-accent',
                        option.value === value
                            ? 'bg-segment text-fg shadow-[0_1px_2px_rgb(20_28_40/0.16)]'
                            : 'text-muted hover:text-fg',
                    )}
                >
                    <input
                        type="radio"
                        name={label}
                        value={option.value}
                        checked={option.value === value}
                        onChange={() => onChange(option.value)}
                        className="sr-only"
                    />
                    {option.label}
                </label>
            ))}
        </fieldset>
    );
}
