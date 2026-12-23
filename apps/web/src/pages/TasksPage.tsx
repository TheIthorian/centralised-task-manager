import { useCallback, useState } from 'react';
import { useInfiniteQuery, type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@ctm/ui';
import type { TaskDto, TaskFilter } from '@ctm/api-client';
import { useAuth } from '../auth/AuthContext.js';
import { PageHeader } from '../components/layout/PageHeader.js';
import { FilterBar, TASK_FILTERS } from '../components/tasks/FilterBar.js';
import { ScrollSentinel } from '../components/tasks/ScrollSentinel.js';
import { TaskCard } from '../components/tasks/TaskCard.js';
import { TasksQueryState } from '../components/tasks/TasksQueryState.js';
import { TaskTable } from '../components/tasks/TaskTable.js';
import { PHONE_QUERY, useMediaQuery } from '../hooks/useMediaQuery.js';
import { useNow } from '../hooks/useNow.js';
import { useOpenTasks } from '../hooks/useOpenTasks.js';
import { nextMorning } from '../lib/snooze.js';
import { filterTasks, parseConditions, toggleCondition, writeConditions, type Condition } from '../lib/task-conditions.js';
import { searchTasks, sliceOf, SortDirection, SortKey, sortTasks, type Sort } from '../lib/task-slices.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';

const DONE_PAGE_SIZE = 50;

/** Every task as a list. The slice, the filters and the search text live in the URL. */
export function TasksPage(): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, select } = useWorkspace();
    const [params, setParams] = useSearchParams();
    const isPhone = useMediaQuery(PHONE_QUERY);
    const now = useNow();
    const [sort, setSort] = useState<Sort>({ key: SortKey.Due, direction: SortDirection.Ascending });
    const filter = TASK_FILTERS.find((value) => value === params.get('filter')) ?? 'all';
    const text = params.get('q') ?? '';
    const conditions = parseConditions(params);
    const open = useOpenTasks();
    const done = useDoneTasks({ enabled: filter === 'done' });
    const query = filter === 'done' ? done : open;
    const loaded =
        filter === 'done' ? (done.data?.pages.flat() ?? []) : sliceOf({ tasks: open.data ?? [], filter, now });
    const matching = searchTasks({ tasks: filterTasks({ tasks: loaded, conditions, now }), text });
    // Completed tasks arrive a page at a time, newest first. Sorting would reshuffle them on every page.
    const tasks = filter === 'done' ? matching : sortTasks({ tasks: matching, sort, now });
    const narrowed = conditions.length > 0 || text !== '';

    const setParam = ({ key, value }: { key: string; value: string }): void =>
        setParams(
            (current) => {
                const next = new URLSearchParams(current);

                if (value) next.set(key, value);
                else next.delete(key);

                return next;
            },
            { replace: true },
        );

    const applyConditions = (next: Condition[]): void =>
        setParams((current) => writeConditions({ params: current, conditions: next }), { replace: true });

    const snooze = (task: TaskDto): void => {
        const date = nextMorning();

        actions.reschedule({
            task,
            // The recurrence rule is the task's own schedule, not part of the snooze.
            timing: { kind: 'due', date: date.toISOString(), recurrence: task.due?.recurrence ?? undefined },
            message: t('tasks.snoozed', {
                date: new Intl.DateTimeFormat(i18n.language, {
                    weekday: 'long',
                    hour: 'numeric',
                    minute: '2-digit',
                }).format(date),
            }),
        });
    };

    const { fetchNextPage } = done;
    const loadMore = useCallback((): void => void fetchNextPage(), [fetchNextPage]);

    return (
        <>
            <PageHeader
                title={t('nav.tasks')}
                summary={
                    query.data &&
                    t(narrowed || filter !== 'all' ? 'tasks.shownCount' : 'tasks.openCount', { count: tasks.length })
                }
            />
            <FilterBar
                filter={filter}
                onFilterChange={(value: TaskFilter) => setParam({ key: 'filter', value: value === 'all' ? '' : value })}
                text={text}
                onTextChange={(value) => setParam({ key: 'q', value })}
                conditions={conditions}
                onToggleCondition={(condition) => applyConditions(toggleCondition({ conditions, condition }))}
                onClearConditions={() => applyConditions([])}
                sources={[
                    ...new Set([
                        ...loaded.map((task) => task.source),
                        ...conditions.flatMap((condition) => (condition.kind === 'source' ? [condition.value] : [])),
                    ]),
                ]}
            />
            <TasksQueryState query={query}>
                {tasks.length === 0 && (
                    <div className="p-5">
                        <EmptyState
                            title={t(narrowed ? 'tasks.emptyFiltered.title' : `tasks.empty.${filter}.title`)}
                            body={t(narrowed ? 'tasks.emptyFiltered.body' : `tasks.empty.${filter}.body`)}
                        />
                    </div>
                )}
                {tasks.length > 0 &&
                    (isPhone ? (
                        <ul>
                            {tasks.map((task) => (
                                <li key={task.id} className="border-b border-hair">
                                    <TaskCard
                                        task={task}
                                        now={now}
                                        pending={actions.pendingIds.has(task.id)}
                                        onToggle={(completed) => actions.setCompleted({ task, completed })}
                                        onOpen={() => select(task.id)}
                                        onSnooze={task.completed ? undefined : () => snooze(task)}
                                        onDelete={() => actions.discard(task)}
                                    />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <TaskTable
                            tasks={tasks}
                            now={now}
                            sort={filter === 'done' ? null : sort}
                            onSort={setSort}
                        />
                    ))}
                {filter === 'done' && done.hasNextPage && (
                    <ScrollSentinel
                        onVisible={loadMore}
                        isLoading={done.isFetchingNextPage}
                        loadingMessage={t('common.loading')}
                    />
                )}
            </TasksQueryState>
        </>
    );
}

function useDoneTasks({ enabled }: { enabled: boolean }): UseInfiniteQueryResult<InfiniteData<TaskDto[]>> {
    const { api } = useAuth();

    return useInfiniteQuery({
        queryKey: ['tasks', 'done'],
        queryFn: ({ pageParam }) => api.listTasks({ filter: 'done', page: pageParam, limit: DONE_PAGE_SIZE }),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => (lastPage.length === DONE_PAGE_SIZE ? pages.length + 1 : undefined),
        enabled,
    });
}
