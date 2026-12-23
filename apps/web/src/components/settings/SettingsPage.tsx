type SettingsPageProps = {
    title: string;
    description?: string;
    children: React.ReactNode;
};

/** The measure and heading every settings page shares. */
export function SettingsPage({ title, description, children }: SettingsPageProps): React.JSX.Element {
    return (
        <div className="flex max-w-[720px] flex-col gap-7 px-4 py-6 md:px-6">
            <div>
                <h2 className="text-base font-semibold text-fg">{title}</h2>
                {description && <p className="max-w-[60ch] pt-1 text-sm text-muted">{description}</p>}
            </div>
            {children}
        </div>
    );
}
