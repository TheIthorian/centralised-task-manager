import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import type { TaskSyncJobDto } from '@ctm/api-client';
import { useAuth } from '../auth/AuthContext.js';

type SyncJobs = {
    /** The latest job for each connection, by connection id. */
    jobs: ReadonlyMap<string, TaskSyncJobDto>;
    /** Records a job the API just returned, ahead of its first progress event. */
    track: (job: TaskSyncJobDto) => void;
};

/** Follows task syncs as the server reports them. */
export function useSyncJobs(): SyncJobs {
    const { api } = useAuth();
    const queryClient = useQueryClient();
    const [jobs, setJobs] = useState<ReadonlyMap<string, TaskSyncJobDto>>(new Map());

    const track = useCallback((job: TaskSyncJobDto): void => {
        setJobs((current) => new Map(current).set(job.connectionId, job));
    }, []);

    useEffect(() => {
        // No URI argument: socket.io reads a namespace from a URI's pathname, and `/api` is not
        // one the server has. `path` alone sends the handshake through the proxy.
        const socket = io({
            path: '/api/socket.io',
            auth: { token: api.getAccessToken() },
            transports: ['websocket'],
        });

        socket.on('sync:progress', (job: TaskSyncJobDto) => {
            track(job);

            if (job.status === 'done') {
                void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                void queryClient.invalidateQueries({ queryKey: ['connectors'] });
            }
        });

        return () => {
            socket.disconnect();
        };
    }, [api, queryClient, track]);

    return { jobs, track };
}
