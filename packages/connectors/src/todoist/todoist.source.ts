import { type Logger, HttpClient } from '@ctm/http-client';

import { TaskConnectorName } from '../types.js';
import type { CreateTaskDto, ExternalTaskSource, OAuthTokens, RemoteTask, UpdateTaskDto } from '../types.js';
import type { TodoistTask, TodoistTasksResponse } from './todoist.types.js';
import { todoistStringToRrule, rruleToTodoistString } from './todoist-recurrence.js';

/** Central's lowest priority, which is what Todoist calls normal and gives every task by default. */
const LOWEST_PRIORITY = 4;

/** The most Todoist returns in one response. */
const MAX_PAGE_SIZE = 200;

/** Configuration required to instantiate a {@link TodoistTaskSource}. */
export type TodoistTaskSourceConfig = {
    logger?: Logger;
};

/** Manage tasks that live in Todoist */
export class TodoistTaskSource implements ExternalTaskSource {
    readonly name = TaskConnectorName.Todoist;

    private readonly http: HttpClient;

    constructor(private readonly config: TodoistTaskSourceConfig) {
        this.http = new HttpClient({ baseUrl: 'https://api.todoist.com/api/v1', logger: config.logger });
    }

    /** Fetch all open tasks from the authenticated user's Todoist account. */
    async fetchTasks(tokens: OAuthTokens): Promise<RemoteTask[]> {
        const tasks: RemoteTask[] = [];
        let cursor: string | null = null;

        do {
            const query = new URLSearchParams({ limit: String(MAX_PAGE_SIZE), ...(cursor && { cursor }) });
            const res: TodoistTasksResponse = await this.http.get<TodoistTasksResponse>(`/tasks?${query}`, {
                Authorization: `Bearer ${tokens.accessToken}`,
            });

            tasks.push(...res.results.map((t) => this.toRemoteTask(t)));
            cursor = res.next_cursor;
        } while (cursor);

        return tasks;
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

    /** Update an existing task in Todoist. */
    async updateTask(tokens: OAuthTokens, sourceId: string, patch: UpdateTaskDto): Promise<RemoteTask> {
        const body: Record<string, unknown> = {
            content: patch.title,
            description: patch.description,
            priority: patch.priority === undefined ? undefined : flipPriority(patch.priority),
        };

        if (patch.due !== undefined) {
            if (patch.due === null) {
                body['due_date'] = null;
            } else {
                body['due_date'] = patch.due.date.toISOString().split('T')[0];

                if (patch.due.recurrence) {
                    body['due_string'] = rruleToTodoistString(patch.due.recurrence);
                }
            }
        }

        if (patch.deadlineDate !== undefined) {
            body['deadline'] = patch.deadlineDate ? { date: patch.deadlineDate.toISOString().split('T')[0] } : null;
        }

        if (patch.duration !== undefined) {
            body['duration'] = patch.duration?.amount ?? null;
            body['duration_unit'] = patch.duration?.unit ?? null;
        }

        // Todoist REST v2 uses POST (not PATCH) for task updates
        const updated = await this.http.post<TodoistTask>(`/tasks/${sourceId}`, body, {
            Authorization: `Bearer ${tokens.accessToken}`,
        });

        return this.toRemoteTask(updated);
    }

    /** Mark a task as complete by posting to the close endpoint. */
    async completeTask(tokens: OAuthTokens, sourceId: string): Promise<void> {
        await this.http.post<void>(`/tasks/${sourceId}/close`, {}, { Authorization: `Bearer ${tokens.accessToken}` });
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
        };
    }
}

/** Todoist's API counts up to 4 (urgent) while Central counts down to 1 (highest), so one formula converts both ways. */
function flipPriority(priority: number): number {
    return 5 - priority;
}
