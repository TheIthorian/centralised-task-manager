import { Component, type ErrorInfo } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ctm/ui';
import { ErrorDetails } from './ErrorDetails.js';

type Props = {
    children: React.ReactNode;
    fallback?: React.ReactNode;
};

type State = {
    error: Error | null;
};

/** Catches JS errors in its subtree and renders an inline fallback. */
export class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error: Error): State {
        return { error };
    }

    componentDidCatch(error: Error, info: ErrorInfo): void {
        console.error('[ErrorBoundary]', error, info.componentStack);
    }

    render(): React.ReactNode {
        const { error } = this.state;
        const { children, fallback } = this.props;

        if (!error) return children;

        return fallback ?? <SectionError error={error} />;
    }
}

function SectionError({ error }: { error: Error }): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <div role="alert" className="m-4 flex max-w-lg flex-col items-start gap-4 rounded-ctm border border-line p-5">
            <div>
                <h2 className="text-base font-semibold text-fg">{t('errors.generic')}</h2>
                <p className="pt-1 text-sm text-muted">{t('crash.section')}</p>
            </div>
            <Button onClick={() => window.location.reload()}>{t('crash.reload')}</Button>
            <ErrorDetails text={`${error.message}\n${error.stack ?? ''}`} />
        </div>
    );
}
