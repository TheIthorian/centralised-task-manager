import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { TaskDto } from '@ctm/api-client';
import { useAuth } from '../auth/AuthContext.js';
import type { WebApiClient } from '../api/web-api-client.js';

/** The most the list endpoint returns at once. */
const PAGE_SIZE = 500;

/** Every open task. The planning views place tasks against each other, so a partial list is wrong. */
export function useOpenTasks(): UseQueryResult<TaskDto[]> {
    const { api } = useAuth();

    return useQuery({ queryKey: ['tasks', 'open'], queryFn: () => fetchAllOpen(api) });
}

async function fetchAllOpen(api: WebApiClient): Promise<TaskDto[]> {
    const all: TaskDto[] = [];

    for (let page = 1; ; page += 1) {
        const batch = await api.listTasks({ status: 'open', page, limit: PAGE_SIZE });

        all.push(...batch);

        if (batch.length < PAGE_SIZE) return all;
    }
}
