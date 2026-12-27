import { randomUUID } from 'node:crypto';
import { type Logger, HttpClient } from '@ctm/http-client';
import { ExternalServiceError } from '@ctm/errors';

import { truncateToDay, toDateString, toDueString, isDateOnly } from '../due-date.js';
import { TaskConnectorName, TaskField } from '../types.js';
import type {
    CreateTaskDto,
    ExternalTaskSource,
    FetchChangesParams,
    OAuthTokens,
    RemoteChanges,
    RemoteTask,
    TaskFields,
    UpdateTaskParams,
} from '../types.js';
import type {
    TodoistCommand,
    TodoistCommandsResponse,
    TodoistSyncItemsResponse,
    TodoistTask,
} from './todoist.types.js';
import { todoistStringToRrule, rruleToTodoistString } from './todoist-recurrence.js';

/** Central's lowest priority, which is what Todoist calls normal and gives every task by default. */
const LOWEST_PRIORITY = 4;

/** Asks Todoist for everything rather than what changed. */
const FULL_SYNC_TOKEN = '*';

/** Configuration required to instantiate a {@link TodoistTaskSource}. */
export type TodoistTaskSourceConfig = {
    logger?: Logger;
};

/** Manage tasks that live in Todoist */
export class TodoistTaskSource implements ExternalTaskSource {
    readonly name = TaskConnectorName.Todoist;
    readonly writableFields: ReadonlySet<TaskField> = new Set(Object.values(TaskField));

    private readonly http: HttpClient;

    constructor(private readonly config: TodoistTaskSourceConfig) {
        this.http = new HttpClient({ baseUrl: 'https://api.todoist.com/api/v1', logger: config.logger });
    }

    /**
     * Fetch tasks changed since the cursor. The first fetch returns open tasks only; later ones
     * include tasks completed since.
     */
    async fetchChanges({ tokens, cursor }: FetchChangesParams): Promise<RemoteChanges> {
        const res = await this.http.post<TodoistSyncItemsResponse>(
            '/sync',
            { sync_token: cursor ?? FULL_SYNC_TOKEN, resource_types: '["items"]' },
            { Authorization: `Bearer ${tokens.accessToken}` },
        );

        return {
            tasks: res.items.filter((t) => !t.is_deleted).map((t) => this.toRemoteTask(t)),
            deletedSourceIds: res.items.filter((t) => t.is_deleted).map((t) => t.id),
            cursor: res.sync_token,
        };
    }

    /** Create a new task in Todoist. */
    async createTask(tokens: OAuthTokens, task: CreateTaskDto): Promise<RemoteTask> {
        const body: Record<string, unknown> = {
            content: task.title,
            description: task.description ?? '',
            priority: flipPriority(task.priority ?? LOWEST_PRIORITY),
        };

        if (task.due) {
            body['due_date'] = task.due.date.toISOString().split('T')[0];

            if (task.due.recurrence) {
                body['due_string'] = rruleToTodoistString(task.due.recurrence);
            }
        }

        if (task.deadlineDate) {
            body['deadline'] = { date: task.deadlineDate.toISOString().split('T')[0] };
        }

        if (task.duration) {
            body['duration'] = task.duration.amount;
            body['duration_unit'] = task.duration.unit;
        }

        const created = await this.http.post<TodoistTask>('/tasks', body, {
            Authorization: `Bearer ${tokens.accessToken}`,
        });

        return this.toRemoteTask(created);
    }

    /** Update, complete or reopen a task. Completing a recurring task moves it to its next date. */
    async updateTask({ tokens, sourceId, changes }: UpdateTaskParams): Promise<TaskField[]> {
        const commands: TodoistCommand[] = [];
        const args = toUpdateArgs(changes);

        if (Object.keys(args).length > 0) {
            commands.push({ type: 'item_update', uuid: randomUUID(), args: { id: sourceId, ...args } });
        }

        if (changes.status) {
            const type = changes.status === 'done' ? 'item_close' : 'item_uncomplete';

            commands.push({ type, uuid: randomUUID(), args: { id: sourceId } });
        }

        if (commands.length === 0) return [];

        const res = await this.http.post<TodoistCommandsResponse>(
            '/sync',
            { commands: JSON.stringify(commands) },
            { Authorization: `Bearer ${tokens.accessToken}` },
        );

        // A rejected command still answers 200, with the reason in its own status.
        for (const status of Object.values(res.sync_status)) {
            if (status !== 'ok') throw new ExternalServiceError(this.name, status.error, status.http_code ?? null);
        }

        return Object.keys(changes) as TaskField[];
    }

    /** Todoist has no empty priority, and its deadlines carry no time. */
    toSourceFields(fields: TaskFields): TaskFields {
        return {
            ...fields,
            description: fields.description || null,
            priority: fields.priority ?? LOWEST_PRIORITY,
            deadline: fields.deadline && truncateToDay(fields.deadline),
        };
    }

    /** Permanently delete a task from Todoist. */
    async deleteTask(tokens: OAuthTokens, sourceId: string): Promise<void> {
        await this.http.delete(`/tasks/${sourceId}`, { Authorization: `Bearer ${tokens.accessToken}` });
    }

    private toRemoteTask(task: TodoistTask): RemoteTask {
        const due = task.due
            ? {
                  date: new Date(task.due.date),
                  timezone: task.due.timezone,
                  recurrence: task.due.is_recurring ? todoistStringToRrule(task.due.string, this.config.logger) : null,
              }
            : null;

        return {
            sourceId: task.id,
            title: task.content,
            description: task.description !== '' ? task.description : null,
            status: task.checked ? 'done' : 'open',
            priority: flipPriority(task.priority),
            due,
            deadline: task.deadline ? new Date(task.deadline.date) : null,
            duration: task.duration ?? null,
            parentSourceId: task.parent_id,
            tags: task.labels,
            updatedAt: task.updated_at ? new Date(task.updated_at) : null,
        };
    }
}

/** Todoist's API counts up to 4 (urgent) while Central counts down to 1 (highest), so one formula converts both ways. */
function flipPriority(priority: number): number {
    return 5 - priority;
}

/** The `item_update` arguments for the given changes. Null clears a value; an absent key leaves it alone. */
function toUpdateArgs(changes: Partial<TaskFields>): Record<string, unknown> {
    const { title, description, priority, tags, due, deadline, duration } = changes;

    return {
        ...(title !== undefined && { content: title }),
        ...(description !== undefined && { description: description ?? '' }),
        ...(priority !== undefined && { priority: flipPriority(priority ?? LOWEST_PRIORITY) }),
        ...(tags !== undefined && { labels: tags }),
        ...(due !== undefined && {
            due: due && {
                date: toDueString(due),
                ...(!isDateOnly(due.date) && { timezone: due.timezone ?? 'UTC' }),
            },
        }),
        ...(deadline !== undefined && { deadline: deadline && { date: toDateString(deadline) } }),
        ...(duration !== undefined && { duration }),
    };
}
