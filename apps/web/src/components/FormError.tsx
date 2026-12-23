/** What went wrong with the form it sits in, announced as soon as it appears. */
export function FormError({ message }: { message: string | null }): React.JSX.Element | null {
    if (!message) return null;

    return (
        <p role="alert" className="rounded-ctm border border-warn-line bg-warn-bg px-3 py-2 text-sm text-fg">
            {message}
        </p>
    );
}
