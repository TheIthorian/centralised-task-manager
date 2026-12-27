import { type Logger, HttpClient } from '@ctm/http-client';
import { ExternalServiceError } from '@ctm/errors';

import { TaskConnectorName } from '../types.js';
import { timestampCursor } from '../change-cursor.js';
import { mapWithConcurrency } from '../map-with-concurrency.js';
import type {
    CreateTaskDto,
    ExternalTaskSource,
    FetchChangesParams,
    OAuthTokens,
    RemoteChanges,
    RemoteTask,
    UpdateTaskDto,
} from '../types.js';
import type { GooglePage, GoogleTaskList, GoogleTask } from './google-tasks.types.js';

/** The most Google returns in one response. */
const MAX_PAGE_SIZE = 100;

const MAX_CONCURRENT_REQUESTS = 5;

/** Configuration required to instantiate a {@link GoogleTasksTaskSource}. */
export type GoogleTasksTaskSourceConfig = {
    logger?: Logger;
};

/** ExternalTaskSource implementation for the Google Tasks API. */
export class GoogleTasksTaskSource implements ExternalTaskSource {
    readonly name = TaskConnectorName.GoogleTasks;

    private readonly http: HttpClient;

    constructor(config: GoogleTasksTaskSourceConfig) {
        this.http = new HttpClient({ baseUrl: 'https://tasks.googleapis.com/tasks/v1', logger: config.logger });
    }

    /** Fetch tasks changed since the cursor, across every task list. */
    async fetchChanges({ tokens, cursor }: FetchChangesParams): Promise<RemoteChanges> {
        const nextCursor = timestampCursor(new Date());
        const lists = await this.fetchAllPages<GoogleTaskList>({ path: '/users/@me/lists', tokens });

        // Google hides a task completed in its own apps. An update has to include those or the
        // completion is never seen, while a first import leaves them out as finished history.
        const query: Record<string, string> = cursor
            ? { showCompleted: 'true', showHidden: 'true', updatedMin: cursor }
            : { showCompleted: 'true', showHidden: 'false' };

        const tasksByList = await mapWithConcurrency({
            items: lists,
            limit: MAX_CONCURRENT_REQUESTS,
            fn: async (list) => {
                const items = await this.fetchAllPages<GoogleTask>({ path: `/lists/${list.id}/tasks`, tokens, query });

                return items.filter((t) => !t.deleted).map((t) => this.toRemoteTask(list.id, t));
            },
        });

        return { tasks: tasksByList.flat(), cursor: nextCursor };
    }

    /** Create a new task in the first task list. */
    async createTask(tokens: OAuthTokens, task: CreateTaskDto): Promise<RemoteTask> {
        const listId = await this.getFirstListId(tokens);
        const created = await this.http.post<GoogleTask>(
            `/lists/${listId}/tasks`,
            {
                title: task.title,
                notes: task.description ?? '',
                due: task.due?.date.toISOString(),
            },
            { Authorization: `Bearer ${tokens.accessToken}` },
        );

        return this.toRemoteTask(listId, created);
    }

    /** Update an existing task. */
    async updateTask(tokens: OAuthTokens, sourceId: string, patch: UpdateTaskDto): Promise<RemoteTask> {
        const [listId, taskId] = this.splitSourceId(sourceId);
        const updated = await this.http.patch<GoogleTask>(
            `/lists/${listId}/tasks/${taskId}`,
            {
                title: patch.title,
                notes: patch.description,
                due: patch.due?.date.toISOString(),
            },
            { Authorization: `Bearer ${tokens.accessToken}` },
        );

        return this.toRemoteTask(listId, updated);
    }

    /** Mark a task as completed. */
    async completeTask(tokens: OAuthTokens, sourceId: string): Promise<void> {
        const [listId, taskId] = this.splitSourceId(sourceId);
        await this.http.patch<unknown>(
            `/lists/${listId}/tasks/${taskId}`,
            { status: 'completed' },
            { Authorization: `Bearer ${tokens.accessToken}` },
        );
    }

    /** Delete a task. */
    async deleteTask(tokens: OAuthTokens, sourceId: string): Promise<void> {
        const [listId, taskId] = this.splitSourceId(sourceId);
        await this.http.delete(`/lists/${listId}/tasks/${taskId}`, {
            Authorization: `Bearer ${tokens.accessToken}`,
        });
    }

    private async fetchAllPages<T>({
        path,
        tokens,
        query = {},
    }: {
        path: string;
        tokens: OAuthTokens;
        query?: Record<string, string>;
    }): Promise<T[]> {
        const all: T[] = [];
        let pageToken: string | undefined;

        do {
            const params = new URLSearchParams({
                ...query,
                maxResults: String(MAX_PAGE_SIZE),
                ...(pageToken && { pageToken }),
            });
            const page: GooglePage<T> = await this.http.get<GooglePage<T>>(`${path}?${params}`, {
                Authorization: `Bearer ${tokens.accessToken}`,
            });

            all.push(...(page.items ?? []));
            pageToken = page.nextPageToken;
        } while (pageToken);

        return all;
    }

    private async getFirstListId(tokens: OAuthTokens): Promise<string> {
        const { items } = await this.http.get<{ items: GoogleTaskList[] }>('/users/@me/lists', {
            Authorization: `Bearer ${tokens.accessToken}`,
        });

        if (!items.length) throw new ExternalServiceError(this.name, 'No Google Task lists found');

        return items[0].id;
    }

    private splitSourceId(sourceId: string): [string, string] {
        const idx = sourceId.indexOf(':');
        return [sourceId.slice(0, idx), sourceId.slice(idx + 1)];
    }

    private toRemoteTask(listId: string, task: GoogleTask): RemoteTask {
        return {
            sourceId: `${listId}:${task.id}`,
            title: task.title,
            description: task.notes ?? null,
            status: task.status === 'completed' ? 'done' : 'open',
            priority: null,
            due: task.due ? { date: new Date(task.due), timezone: null, recurrence: null } : null,
            deadline: null,
            duration: null,
            parentSourceId: null,
            tags: [],
        };
    }
}
