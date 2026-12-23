import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouteError } from 'react-router';
import { Button, LinkButton } from '@ctm/ui';
import { ErrorDetails } from '../components/ErrorDetails.js';
import { CentredPage } from '../components/layout/CentredPage.js';
import { isChunkLoadError, reloadForStaleDeployment } from '../lib/stale-deployment.js';

/** Full-page error view rendered by React Router when a route throws. */
export function ErrorPage(): React.JSX.Element {
    const { t } = useTranslation();
    const error = useRouteError();

    useEffect(() => {
        if (isChunkLoadError(error)) reloadForStaleDeployment();
    }, [error]);

    return (
        <CentredPage title={t('errors.generic')} description={t('crash.page')}>
            <div className="flex flex-wrap gap-2">
                <Button onClick={() => window.location.reload()}>{t('crash.reload')}</Button>
                <LinkButton variant="secondary" href="/">
                    {t('nav.backToTasks')}
                </LinkButton>
            </div>
            <ErrorDetails text={describe(error)} />
        </CentredPage>
    );
}

function describe(error: unknown): string {
    if (error instanceof Error) return error.message;

    return typeof error === 'string' ? error : JSON.stringify(error);
}
