import { useTranslation } from 'react-i18next';
import { CentralMark } from '@ctm/ui';

type CentredPageProps = {
    title: string;
    /** A line above the title that says who or what is asking. */
    eyebrow?: string;
    description?: string;
    children: React.ReactNode;
};

/** Frame for pages outside the workspace: signing in, consent, and pages that failed. */
export function CentredPage({ title, eyebrow, description, children }: CentredPageProps): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <main className="flex min-h-dvh justify-center bg-nav-bg px-4 py-10 md:items-center">
            <div className="flex w-full max-w-[400px] flex-col gap-6">
                <p className="flex items-center gap-2 text-base font-semibold tracking-tight text-fg">
                    <CentralMark size={20} />
                    {t('app.name')}
                </p>
                <div className="flex flex-col gap-6 rounded-[var(--radius-overlay)] border border-line bg-bg p-6">
                    <div>
                        {eyebrow && <p className="break-words pb-1 text-sm text-muted">{eyebrow}</p>}
                        <h1 className="text-xl font-semibold tracking-tight text-fg">{title}</h1>
                        {description && <p className="break-words pt-1 text-sm text-muted">{description}</p>}
                    </div>
                    {children}
                </div>
            </div>
        </main>
    );
}
