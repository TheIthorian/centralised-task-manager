import type { QueryClient } from '@tanstack/react-query';
import type { ConnectorStatusDto, TaskDto, UserDto } from '@ctm/api-client';
import { loadOfflineCopy, saveOfflineCopy } from './offline-store.js';

const TASKS_KEY = ['tasks', 'open'];
const CONNECTORS_KEY = ['connectors'];
const SAVED_KEYS = [TASKS_KEY, CONNECTORS_KEY].map((key) => JSON.stringify(key));

type KeepOfflineCopyParams = {
    queryClient: QueryClient;
    /** The signed-in user, read at save time so nothing is saved after signing out. */
    getUser: () => UserDto | null;
};

/** Save open tasks each time the server returns them. Returns a function that stops. */
export function keepOfflineCopy({ queryClient, getUser }: KeepOfflineCopyParams): () => void {
    return queryClient.getQueryCache().subscribe((event) => {
        // A manual update is the copy being restored, not something the server sent.
        if (event.type !== 'updated' || event.action.type !== 'success' || event.action.manual) return;
        if (!SAVED_KEYS.includes(JSON.stringify(event.query.queryKey))) return;

        const user = getUser();
        const tasks = queryClient.getQueryState<TaskDto[]>(TASKS_KEY);

        if (!user || !tasks?.data) return;

        void saveOfflineCopy({
            user,
            tasks: tasks.data,
            connectors: queryClient.getQueryData<ConnectorStatusDto[]>(CONNECTORS_KEY) ?? [],
            savedAt: tasks.dataUpdatedAt,
        });
    });
}

/** Put the saved tasks where the screens read them. Returns whose they are, or null when none are saved. */
export async function restoreOfflineCopy(queryClient: QueryClient): Promise<UserDto | null> {
    const copy = await loadOfflineCopy();

    if (!copy) return null;

    queryClient.setQueryData(TASKS_KEY, copy.tasks, { updatedAt: copy.savedAt });
    queryClient.setQueryData(CONNECTORS_KEY, copy.connectors, { updatedAt: copy.savedAt });

    return copy.user;
}
