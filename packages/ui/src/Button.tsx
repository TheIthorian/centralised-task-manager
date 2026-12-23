import { type ButtonHTMLAttributes } from 'react';
import { buttonClassName, type ButtonSize, type ButtonVariant } from './button-styles.js';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
};

/** The standard button, in four variants and two sizes. */
export function Button({
    variant = 'primary',
    size = 'md',
    className,
    children,
    ...props
}: ButtonProps): React.JSX.Element {
    return (
        <button className={buttonClassName({ variant, size, className })} {...props}>
            {children}
        </button>
    );
}
