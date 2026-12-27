import { useCallback, useEffect, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import type { TaskSyncJobDto } from '@ctm/api-client';
import { useAuth } from '../auth/AuthContext.js';
import { openAuthenticatedSocket } from '../lib/authenticated-socket.js';

const POLL_MS = 2_000;
const POLL_AFTER_ERROR_MS = 15_000;

type SyncJobs = {
    /** The latest job for each connection, by connection id. */
    jobs: ReadonlyMap<string, TaskSyncJobDto>;
    /** Records a job the API just returned, ahead of its first progress event. */
    track: (job: TaskSyncJobDto) => void;
};

/**
 * Follows task syncs as the server reports them. Running ones are also polled, since a progress
 * event sent while the live connection is down is never repeated.
 */
export function useSyncJobs(): SyncJobs {
    const { api } = useAuth();
    const queryClient = useQueryClient();
    const [jobs, setJobs] = useState<ReadonlyMap<string, TaskSyncJobDto>>(new Map());

    const track = useCallback(
        (job: TaskSyncJobDto): void => {
            setJobs((current) => {
                const known = current.get(job.connectionId);
                // Events and responses can arrive out of order, and a finished job never restarts.
                const outdated = known?.id === job.id && !isActive(known) && isActive(job);

                return outdated ? current : new Map(current).set(job.connectionId, job);
            });

            if (job.status === 'done') {
                void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                void queryClient.invalidateQueries({ queryKey: ['connectors'] });
            }
        },
        [queryClient],
    );

    useEffect(() => {
        const { socket, close } = openAuthenticatedSocket({ api, namespace: '/' });

        socket.on('sync:progress', track);

        return close;
    }, [api, track]);

    useQueries({
        queries: [...jobs.values()].filter(isActive).map(({ connectionId, id: jobId }) => ({
            queryKey: ['sync-job', connectionId, jobId],
            queryFn: async (): Promise<TaskSyncJobDto> => {
                const job = await api.getSyncJob({ connectionId, jobId });

                track(job);

                return job;
            },
            retry: false,
            refetchInterval: ({ state }: { state: { status: string } }): number =>
                state.status === 'error' ? POLL_AFTER_ERROR_MS : POLL_MS,
        })),
    });

    return { jobs, track };
}

function isActive({ status }: TaskSyncJobDto): boolean {
    return status === 'queued' || status === 'running';
}
