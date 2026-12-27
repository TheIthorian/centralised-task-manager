import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Banner, Button, EmptyState, Skeleton } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';

type TasksQueryStateProps = {
    query: Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch' | 'data'>;
    children: React.ReactNode;
};

/** Loading and failure for a view of tasks. Tasks already on screen stay there if a refetch fails. */
export function TasksQueryState({ query, children }: TasksQueryStateProps): React.JSX.Element {
    const { t } = useTranslation();
    const { isOffline } = useAuth();

    if (isOffline && query.data === undefined) {
        return (
            <div className="p-5">
                <EmptyState title={t('offline.notSaved.title')} body={t('offline.notSaved.body')} />
            </div>
        );
    }

    if (query.isPending) {
        return (
            <div role="status" aria-label={t('common.loading')} className="p-5">
                <Skeleton rows={6} />
            </div>
        );
    }

    return (
        <>
            {query.isError && !isOffline && (
                <div className="p-4 md:px-5">
                    <Banner
                        tone="warn"
                        title={t('tasks.loadFailed.title')}
                        body={getErrorMessage(query.error, t('tasks.loadFailed.body'))}
                        action={
                            <Button variant="secondary" className="self-start" onClick={() => void query.refetch()}>
                                {t('common.retry')}
                            </Button>
                        }
                    />
                </div>
            )}
            {query.data !== undefined && children}
        </>
    );
}
