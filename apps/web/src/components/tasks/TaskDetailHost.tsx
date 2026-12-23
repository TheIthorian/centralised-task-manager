import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Sheet, Skeleton } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { NARROW_QUERY, useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useOpenTasks } from '../../hooks/useOpenTasks.js';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { TaskDetail } from './TaskDetail.js';

/** Shows the open task: docked beside the page where there is room, over it where there is not. */
export function TaskDetailHost(): React.JSX.Element | null {
    const { t } = useTranslation();
    const { api } = useAuth();
    const { selectedId, clearSelection } = useWorkspace();
    const narrow = useMediaQuery(NARROW_QUERY);
    const headingId = useId();
    const openTasks = useOpenTasks();
    const listed = openTasks.data?.find((task) => task.id === selectedId);

    // A completed task is not in the open list, but a link to it should still work.
    const single = useQuery({
        queryKey: ['tasks', 'detail', selectedId],
        queryFn: () => api.getTask({ id: selectedId ?? '' }),
        enabled: selectedId !== null && !openTasks.isPending && !listed,
        retry: false,
    });
    const task = listed ?? single.data;

    const content = task ? (
        <TaskDetail key={task.id} task={task} headingId={headingId} onClose={clearSelection} />
    ) : (
        <div className="flex flex-col gap-4 p-5">
            <h2 id={headingId} className="sr-only">
                {t('taskDetail.title')}
            </h2>
            {single.isError ? (
                <>
                    <Banner
                        tone="warn"
                        title={t('taskDetail.loadFailed.title')}
                        body={getErrorMessage(single.error, t('taskDetail.loadFailed.body'))}
                    />
                    <Button variant="secondary" onClick={clearSelection}>
                        {t('taskDetail.close')}
                    </Button>
                </>
            ) : (
                <Skeleton rows={4} />
            )}
        </div>
    );

    if (narrow) {
        return (
            <Sheet
                open={selectedId !== null}
                onClose={clearSelection}
                labelledBy={headingId}
                dragHandleLabel={t('taskDetail.close')}
            >
                {content}
            </Sheet>
        );
    }

    if (selectedId === null) return null;

    return (
        <aside
            aria-labelledby={headingId}
            className="sticky top-0 flex h-dvh w-[344px] shrink-0 flex-col border-l border-hair bg-bg"
        >
            {content}
        </aside>
    );
}
