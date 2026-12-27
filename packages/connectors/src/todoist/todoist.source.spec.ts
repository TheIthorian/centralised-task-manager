import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '@ctm/http-client';
import { ExternalServiceError } from '@ctm/errors';
import { TodoistTaskSource } from './todoist.source.js';
import type { OAuthTokens, TaskFields } from '../types.js';
import type { TodoistCommand } from './todoist.types.js';

vi.mock('@ctm/http-client', () => {
    return {
        HttpClient: class MockHttpClient {
            get = vi.fn();
            post = vi.fn();
            delete = vi.fn();
        },
    };
});

const tokens: OAuthTokens = {
    accessToken: 'test_access_token',
    refreshToken: 'test_refresh_token',
    expiresAt: new Date(Date.now() + 3_600_000),
};

/** Central priority paired with the value Todoist's API uses for it. */
const PRIORITY_PAIRS = [
    { central: 1, todoist: 4 },
    { central: 2, todoist: 3 },
    { central: 3, todoist: 2 },
    { central: 4, todoist: 1 },
];

function makeTodoistTask({ priority }: { priority: number }): object {
    return {
        id: 'task-1',
        content: 'Task',
        description: '',
        checked: false,
        priority,
        due: null,
        deadline: null,
        duration: null,
        parent_id: null,
        labels: [],
    };
}

describe('TodoistTaskSource', () => {
    let source: TodoistTaskSource;
    let mockHttp: any;

    beforeEach(() => {
        vi.clearAllMocks();
        source = new TodoistTaskSource({});
        mockHttp = (source as any).http;
    });

    describe('source properties', () => {
        it('name is "todoist"', () => {
            expect(source.name).toBe('todoist');
        });
    });

    describe('fetchChanges', () => {
        it('maps Todoist tasks to RemoteTask shape', async () => {
            mockHttp.post.mockResolvedValue({
                items: [
                    {
                        id: 'task-1',
                        content: 'Buy milk',
                        description: 'From the supermarket',
                        checked: false,
                        priority: 2,
                        due: {
                            date: '2026-06-01',
                            timezone: 'America/New_York',
                            string: '',
                            lang: 'en',
                            is_recurring: false,
                        },
                        deadline: null,
                        duration: null,
                        parent_id: null,
                        labels: ['shopping', 'errands'],
                    },
                ],
                sync_token: 'token-1',
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(mockHttp.post).toHaveBeenCalledWith(
                '/sync',
                { sync_token: '*', resource_types: '["items"]' },
                { Authorization: 'Bearer test_access_token' },
            );
            expect(tasks).toHaveLength(1);
            expect(tasks[0]).toMatchObject({
                sourceId: 'task-1',
                title: 'Buy milk',
                description: 'From the supermarket',
                status: 'open',
                priority: 3,
                tags: ['shopping', 'errands'],
                deadline: null,
                duration: null,
                parentSourceId: null,
            });
            expect(tasks[0].due).toMatchObject({ timezone: 'America/New_York', recurrence: null });
            expect(tasks[0].due?.date).toBeInstanceOf(Date);
        });

        it('asks for everything without a cursor and returns the one to resume from', async () => {
            mockHttp.post.mockResolvedValue({ items: [], sync_token: 'token-1' });

            const changes = await source.fetchChanges({ tokens, cursor: null });

            expect(mockHttp.post.mock.calls[0][1]).toEqual({ sync_token: '*', resource_types: '["items"]' });
            expect(changes.cursor).toBe('token-1');
        });

        it('resumes from the cursor and reports tasks completed since', async () => {
            mockHttp.post.mockResolvedValue({
                items: [{ ...makeTodoistTask({ priority: 1 }), checked: true }],
                sync_token: 'token-2',
            });

            const changes = await source.fetchChanges({ tokens, cursor: 'token-1' });

            expect(mockHttp.post.mock.calls[0][1]).toMatchObject({ sync_token: 'token-1' });
            expect(changes.tasks[0]?.status).toBe('done');
        });

        it('reports deleted tasks apart from the rest', async () => {
            mockHttp.post.mockResolvedValue({
                items: [{ ...makeTodoistTask({ priority: 1 }), is_deleted: true }],
                sync_token: 'token-2',
            });

            expect(await source.fetchChanges({ tokens, cursor: 'token-1' })).toMatchObject({
                tasks: [],
                deletedSourceIds: ['task-1'],
            });
        });

        it('maps recurring due dates to RRULE recurrence string', async () => {
            mockHttp.post.mockResolvedValue({
                items: [
                    {
                        id: 'task-2',
                        content: 'Daily standup',
                        description: '',
                        checked: false,
                        priority: 1,
                        due: {
                            date: '2026-06-01',
                            timezone: null,
                            string: 'every day',
                            lang: 'en',
                            is_recurring: true,
                        },
                        deadline: null,
                        duration: null,
                        parent_id: null,
                        labels: [],
                    },
                ],
                sync_token: 'token-1',
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].due?.recurrence).toBe('FREQ=DAILY');
        });

        it('maps deadline and duration fields', async () => {
            mockHttp.post.mockResolvedValue({
                items: [
                    {
                        id: 'task-3',
                        content: 'Sprint task',
                        description: '',
                        checked: false,
                        priority: 1,
                        due: null,
                        deadline: { date: '2026-06-15', lang: 'en', string: 'Jun 15' },
                        duration: { amount: 90, unit: 'minute' },
                        parent_id: null,
                        labels: [],
                    },
                ],
                sync_token: 'token-1',
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].deadline).toBeInstanceOf(Date);
            expect(tasks[0].duration).toEqual({ amount: 90, unit: 'minute' });
        });

        it('maps parent_id to parentSourceId', async () => {
            mockHttp.post.mockResolvedValue({
                items: [
                    {
                        id: 'child-1',
                        content: 'Child task',
                        description: '',
                        checked: false,
                        priority: 1,
                        due: null,
                        deadline: null,
                        duration: null,
                        parent_id: 'parent-1',
                        labels: [],
                    },
                ],
                sync_token: 'token-1',
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].parentSourceId).toBe('parent-1');
        });

        it('maps completed tasks to status "done"', async () => {
            mockHttp.post.mockResolvedValue({
                items: [
                    {
                        id: 't2',
                        content: 'Done task',
                        description: '',
                        checked: true,
                        priority: 1,
                        due: null,
                        deadline: null,
                        duration: null,
                        parent_id: null,
                        labels: [],
                    },
                ],
                sync_token: 'token-1',
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].status).toBe('done');
        });

        it('sets due to null when no due date', async () => {
            mockHttp.post.mockResolvedValue({
                items: [
                    {
                        id: 't3',
                        content: 'No due',
                        description: '',
                        checked: false,
                        priority: 1,
                        due: null,
                        deadline: null,
                        duration: null,
                        parent_id: null,
                        labels: [],
                    },
                ],
                sync_token: 'token-1',
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].due).toBeNull();
        });
    });

    describe('priority', () => {
        it.each(PRIORITY_PAIRS)('reads Todoist $todoist as $central', async ({ central, todoist }) => {
            mockHttp.post.mockResolvedValue({ items: [makeTodoistTask({ priority: todoist })], sync_token: 'token-1' });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].priority).toBe(central);
        });

        it.each(PRIORITY_PAIRS)('creates $central as Todoist $todoist', async ({ central, todoist }) => {
            mockHttp.post.mockResolvedValue(makeTodoistTask({ priority: todoist }));

            const task = await source.createTask(tokens, { title: 'Task', priority: central });

            expect(mockHttp.post.mock.calls[0][1].priority).toBe(todoist);
            expect(task.priority).toBe(central);
        });

        it.each(PRIORITY_PAIRS)('updates to $central as Todoist $todoist', async ({ central, todoist }) => {
            const [command] = await sentCommands({ priority: central });

            expect(command?.args['priority']).toBe(todoist);
        });

        it('creates with Todoist normal when no priority is given', async () => {
            mockHttp.post.mockResolvedValue(makeTodoistTask({ priority: 1 }));

            await source.createTask(tokens, { title: 'Task' });

            expect(mockHttp.post.mock.calls[0][1].priority).toBe(1);
        });
    });

    describe('createTask', () => {
        it('POSTs task fields to /tasks', async () => {
            mockHttp.post.mockResolvedValue({
                id: 'new-1',
                content: 'Buy coffee',
                description: '',
                checked: false,
                priority: 2,
                due: null,
                deadline: null,
                duration: null,
                parent_id: null,
                labels: [],
            });

            const task = await source.createTask(tokens, { title: 'Buy coffee', priority: 2 });

            expect(task.sourceId).toBe('new-1');
            expect(task.title).toBe('Buy coffee');
            expect(mockHttp.post).toHaveBeenCalledWith(
                '/tasks',
                expect.objectContaining({ content: 'Buy coffee', priority: 3 }),
                { Authorization: 'Bearer test_access_token' },
            );
        });

        it('sends due_date and due_string for recurring tasks', async () => {
            mockHttp.post.mockResolvedValue({
                id: 'new-2',
                content: 'Stand up',
                description: '',
                checked: false,
                priority: 1,
                due: { date: '2026-06-01', timezone: null, string: 'every day', lang: 'en', is_recurring: true },
                deadline: null,
                duration: null,
                parent_id: null,
                labels: [],
            });

            await source.createTask(tokens, {
                title: 'Stand up',
                due: { date: new Date('2026-06-01'), recurrence: 'FREQ=DAILY' },
            });

            expect(mockHttp.post).toHaveBeenCalledWith(
                '/tasks',
                expect.objectContaining({ due_date: '2026-06-01', due_string: 'every day' }),
                expect.anything(),
            );
        });
    });

    describe('updateTask', () => {
        it('sends only the changed fields', async () => {
            expect(await sentCommands({ title: 'Updated' })).toEqual([
                { type: 'item_update', uuid: expect.any(String), args: { id: 'task-1', content: 'Updated' } },
            ]);
        });

        it('completes and reopens', async () => {
            expect(await sentCommands({ status: 'done' })).toMatchObject([{ type: 'item_close' }]);
            expect(await sentCommands({ status: 'open' })).toMatchObject([{ type: 'item_uncomplete' }]);
        });

        it.each([
            { name: 'a day', date: '2026-06-01T00:00:00.000Z', timezone: null, sent: { date: '2026-06-01' } },
            {
                name: 'a time',
                date: '2026-06-01T09:30:00.000Z',
                timezone: 'Europe/London',
                sent: { date: '2026-06-01T09:30:00.000Z', timezone: 'Europe/London' },
            },
        ])('sends $name as a due date', async ({ date, timezone, sent }) => {
            const [command] = await sentCommands({ due: { date: new Date(date), timezone, recurrence: null } });

            expect(command?.args['due']).toEqual(sent);
        });

        it('clears empty values', async () => {
            const [command] = await sentCommands({ due: null, deadline: null, duration: null, description: null });

            expect(command?.args).toEqual({ id: 'task-1', due: null, deadline: null, duration: null, description: '' });
        });

        it('fails with the upstream status when Todoist rejects a command', async () => {
            mockHttp.post.mockResolvedValue({
                sync_status: { a: 'ok', b: { error: 'Item not found', error_code: 22, http_code: 404 } },
            });

            await expect(
                source.updateTask({ tokens, sourceId: 'task-1', changes: { title: 'x' } }),
            ).rejects.toMatchObject({ name: 'ExternalServiceError', upstreamStatus: 404 });
        });
    });

    describe('deleteTask', () => {
        it('sends DELETE to the task endpoint', async () => {
            mockHttp.delete.mockResolvedValue(undefined);

            await source.deleteTask(tokens, 'task-1');

            expect(mockHttp.delete).toHaveBeenCalledWith('/tasks/task-1', {
                Authorization: 'Bearer test_access_token',
            });
        });
    });

    describe('error handling', () => {
        it('propagates ExternalServiceError from HttpClient', async () => {
            mockHttp.post.mockRejectedValue(
                new ExternalServiceError('https://api.todoist.com/rest/v2/tasks', 'HTTP 429: rate limited'),
            );

            await expect(source.fetchChanges({ tokens, cursor: null })).rejects.toThrow(ExternalServiceError);
        });

        it('rethrows non-http errors unchanged', async () => {
            mockHttp.post.mockRejectedValue(new TypeError('network fail'));

            await expect(source.fetchChanges({ tokens, cursor: null })).rejects.toThrow(TypeError);
        });
    });

    async function sentCommands(changes: Partial<TaskFields>): Promise<TodoistCommand[]> {
        mockHttp.post.mockReset().mockResolvedValue({ sync_status: { a: 'ok' } });

        await source.updateTask({ tokens, sourceId: 'task-1', changes });

        return JSON.parse(mockHttp.post.mock.calls[0][1].commands) as TodoistCommand[];
    }
});
