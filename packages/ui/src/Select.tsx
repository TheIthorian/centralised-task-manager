import type { SelectHTMLAttributes } from 'react';
import clsx from 'clsx';
import { Icon } from './Icon.js';

/** Native select with a chevron inset to match the text. Browsers pin their own to the edge and ignore padding. */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>): React.JSX.Element {
    return (
        <div className="relative">
            <select
                className={clsx(
                    'h-11 w-full appearance-none rounded-ctm border border-line bg-panel pl-3 pr-8 text-sm text-fg md:h-[34px]',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                    'disabled:cursor-not-allowed disabled:opacity-50',
                    className,
                )}
                {...props}
            >
                {children}
            </select>
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
                <Icon name="expand" size={12} />
            </span>
        </div>
    );
}
