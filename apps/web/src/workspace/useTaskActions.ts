import { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CreateTaskDto, SetFuzzyDeadlineDto, TaskDto, UpdateTaskDto } from '@ctm/api-client';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { OfflineError } from '../lib/errors.js';
import { useToast, type ToastAction } from '../toast/ToastContext.js';

/** A new date or window for a task. Each replaces the other on the server. */
export type NewTiming =
    | { kind: 'due'; date: string; recurrence?: string }
    | { kind: 'fuzzy'; fuzzy: SetFuzzyDeadlineDto };

export type TaskActions = {
    /** The server cannot be reached, so every write here is refused. */
    readOnly: boolean;
    /** Tasks with a write in flight. Their rows dim and hold still. */
    pendingIds: ReadonlySet<string>;
    /** The last failure from an action with nowhere of its own to show one. */
    failure: string | null;
    dismissFailure: () => void;
    create: (params: { dto: CreateTaskDto; fuzzy?: SetFuzzyDeadlineDto }) => Promise<TaskDto>;
    /** Saves fields and, when it changed, the timing. Throws so a form can show the reason. */
    save: (params: { task: TaskDto; dto: UpdateTaskDto; timing?: NewTiming }) => Promise<void>;
    remove: (task: TaskDto) => Promise<void>;
    setCompleted: (params: { task: TaskDto; completed: boolean }) => void;
    /** Moves a task and confirms it in a toast that can put it back. */
    reschedule: (params: { task: TaskDto; timing: NewTiming; message: string }) => void;
    /** `remove` for a control with nowhere to show an error. */
    discard: (task: TaskDto) => void;
};

/** Every write to a task. Each one posts, then refetches: nothing is shown before the server has it. */
export function useTaskActions(): TaskActions {
    const { t } = useTranslation();
    const { api, isOffline } = useAuth();
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
    const [failure, setFailure] = useState<string | null>(null);

    const write = useCallback(
        async <T>({ id, run }: { id: string; run: () => Promise<T> }): Promise<T> => {
            if (isOffline) throw new OfflineError(t('offline.readOnly'));

            setPendingIds((current) => new Set(current).add(id));

            try {
                return await run();
            } finally {
                // A write can be two calls, so the first may have landed even when the second failed.
                await queryClient.invalidateQueries({ queryKey: ['tasks'] });
                setPendingIds((current) => new Set([...current].filter((other) => other !== id)));
            }
        },
        [isOffline, queryClient, t],
    );

    const applyTiming = useCallback(
        async ({ id, timing }: { id: string; timing: NewTiming }): Promise<void> => {
            if (timing.kind === 'fuzzy') {
                await api.setFuzzyDeadline({ id, dto: timing.fuzzy });
                return;
            }

            await api.updateTask({ id, dto: { due: { date: timing.date, recurrence: timing.recurrence } } });
        },
        [api],
    );

    return useMemo((): TaskActions => {
        const attempt = async (run: () => Promise<void>): Promise<void> => {
            setFailure(null);

            try {
                await run();
            } catch (error) {
                setFailure(getErrorMessage(error, t('tasks.writeFailed.body')));
            }
        };

        const confirm = ({ message, undo }: { message: string; undo?: () => Promise<void> }): void => {
            const action: ToastAction | undefined = undo && {
                label: t('common.undo'),
                run: () => void attempt(undo),
            };

            showToast({ title: message, action });
        };

        const remove = async (task: TaskDto): Promise<void> => {
            await write({ id: task.id, run: () => api.deleteTask({ id: task.id }) });
            confirm({ message: t('tasks.deleted') });
        };

        const setStatus = ({ id, completed }: { id: string; completed: boolean }): Promise<TaskDto> =>
            write({ id, run: () => api.setTaskStatus({ id, dto: { status: completed ? 'done' : 'open' } }) });

        return {
            readOnly: isOffline,
            pendingIds,
            failure,
            dismissFailure: () => setFailure(null),
            create: async ({ dto, fuzzy }) => {
                if (isOffline) throw new OfflineError(t('offline.readOnly'));

                const created = await api.createTask({ dto });

                try {
                    if (fuzzy) await api.setFuzzyDeadline({ id: created.id, dto: fuzzy });
                } finally {
                    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
                }

                return created;
            },
            save: async ({ task, dto, timing }) => {
                await write({
                    id: task.id,
                    run: async () => {
                        await api.updateTask({ id: task.id, dto });

                        if (timing) await applyTiming({ id: task.id, timing });
                    },
                });
                confirm({ message: t('tasks.saved') });
            },
            remove,
            discard: (task) => void attempt(() => remove(task)),
            setCompleted: ({ task, completed }) =>
                void attempt(async () => {
                    await setStatus({ id: task.id, completed });
                    confirm({
                        message: completed ? t('tasks.completed') : t('tasks.reopened'),
                        undo: async () => {
                            await setStatus({ id: task.id, completed: !completed });
                        },
                    });
                }),
            reschedule: ({ task, timing, message }) =>
                void attempt(async () => {
                    const previous = storedTiming(task);

                    await write({ id: task.id, run: () => applyTiming({ id: task.id, timing }) });
                    confirm({
                        message,
                        undo:
                            previous &&
                            (() => write({ id: task.id, run: () => applyTiming({ id: task.id, timing: previous }) })),
                    });
                }),
        };
    }, [api, applyTiming, failure, isOffline, pendingIds, queryClient, showToast, t, write]);
}

/** What to send to put a task back. The API cannot clear a date, so an undated task has no way back. */
function storedTiming(task: TaskDto): NewTiming | undefined {
    if (task.due) return { kind: 'due', date: task.due.date, recurrence: task.due.recurrence ?? undefined };
    if (!task.fuzzyDeadline) return undefined;

    return {
        kind: 'fuzzy',
        fuzzy: { type: task.fuzzyDeadline.type, remindEvery: task.fuzzyDeadline.remindEvery ?? undefined },
    };
}
