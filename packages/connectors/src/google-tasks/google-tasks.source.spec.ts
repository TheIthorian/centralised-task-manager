import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleTasksTaskSource } from './google-tasks.source.js';
import type { OAuthTokens, TaskFields } from '../types.js';

vi.mock('@ctm/http-client', () => {
    return {
        HttpClient: class MockHttpClient {
            get = vi.fn();
            post = vi.fn();
            patch = vi.fn();
            delete = vi.fn();
        },
    };
});

const tokens: OAuthTokens = {
    accessToken: 'google_access_token',
    refreshToken: 'google_refresh_token',
    expiresAt: new Date(Date.now() + 3_600_000),
};

const authHeader = { Authorization: `Bearer ${tokens.accessToken}` };

const listA = { id: 'list-a', title: 'My Tasks' };
const listB = { id: 'list-b', title: 'Work' };

function makeGoogleTask(
    overrides: Partial<{
        id: string;
        title: string;
        notes: string;
        status: 'needsAction' | 'completed';
        due: string;
        deleted: boolean;
        hidden: boolean;
    }> = {},
): object {
    return {
        kind: 'tasks#task',
        id: 'task-1',
        etag: 'etag',
        title: 'Test Task',
        updated: new Date().toISOString(),
        selfLink: '',
        position: '0',
        status: 'needsAction',
        ...overrides,
    };
}

describe('GoogleTasksTaskSource', () => {
    let source: GoogleTasksTaskSource;
    let mockHttp: any;

    beforeEach(() => {
        vi.clearAllMocks();
        source = new GoogleTasksTaskSource({});
        mockHttp = (source as any).http;
    });

    it('name is "google_tasks"', () => {
        expect(source.name).toBe('google_tasks');
    });

    describe('fetchChanges', () => {
        it('fetches tasks across all lists and maps to RemoteTask shape', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA] });
                if (path.includes('list-a'))
                    return Promise.resolve({
                        items: [makeGoogleTask({ id: 't1', title: 'Buy milk', notes: 'Full fat' })],
                    });
                return Promise.resolve({ items: [] });
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(mockHttp.get).toHaveBeenCalledWith('/users/@me/lists?maxResults=100', authHeader);
            expect(tasks).toHaveLength(1);
            expect(tasks[0]).toMatchObject({
                sourceId: 'list-a:t1',
                title: 'Buy milk',
                description: 'Full fat',
                status: 'open',
                priority: null,
                due: null,
                deadline: null,
                duration: null,
                parentSourceId: null,
                tags: [],
            });
        });

        it('fetches tasks from multiple lists concurrently', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA, listB] });
                if (path.includes('list-a'))
                    return Promise.resolve({ items: [makeGoogleTask({ id: 'ta', title: 'A task' })] });
                if (path.includes('list-b'))
                    return Promise.resolve({ items: [makeGoogleTask({ id: 'tb', title: 'B task' })] });
                return Promise.resolve({ items: [] });
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks).toHaveLength(2);
            expect(tasks.map((t) => t.sourceId).sort()).toEqual(['list-a:ta', 'list-b:tb']);
        });

        it('maps due date to DueDate shape', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA] });
                return Promise.resolve({ items: [makeGoogleTask({ due: '2026-06-15T00:00:00.000Z' })] });
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].due).toMatchObject({ timezone: null, recurrence: null });
            expect(tasks[0].due?.date).toBeInstanceOf(Date);
        });

        it('maps completed tasks to status "done"', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA] });
                return Promise.resolve({ items: [makeGoogleTask({ status: 'completed' })] });
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks[0].status).toBe('done');
        });

        it('reports deleted tasks apart from the rest', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA] });
                return Promise.resolve({
                    items: [
                        makeGoogleTask({ id: 'deleted', deleted: true }),
                        makeGoogleTask({ id: 'visible', title: 'Visible' }),
                    ],
                });
            });

            const { tasks, deletedSourceIds } = await source.fetchChanges({ tokens, cursor: null });

            expect(tasks.map((t) => t.sourceId)).toEqual(['list-a:visible']);
            expect(deletedSourceIds).toEqual(['list-a:deleted']);
        });

        it('returns empty array when list has no items', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA] });
                return Promise.resolve({});
            });

            const tasks = (await source.fetchChanges({ tokens, cursor: null })).tasks;

            expect(tasks).toHaveLength(0);
        });

        it('reads every page of a list', async () => {
            mockHttp.get.mockImplementation((path: string) => {
                if (path.startsWith('/users/@me/lists')) return Promise.resolve({ items: [listA] });
                if (path.includes('pageToken=p2')) return Promise.resolve({ items: [makeGoogleTask({ id: 't2' })] });
                return Promise.resolve({ items: [makeGoogleTask({ id: 't1' })], nextPageToken: 'p2' });
            });

            const { tasks } = await source.fetchChanges({ tokens, cursor: null });

            expect(tasks.map((t) => t.sourceId)).toEqual(['list-a:t1', 'list-a:t2']);
        });

        it('asks only for changes since the cursor, including tasks completed in Google apps', async () => {
            const cursor = '2026-06-01T10:00:00.000Z';
            mockHttp.get.mockImplementation((path: string) =>
                Promise.resolve({
                    items: path.startsWith('/users/@me/lists')
                        ? [listA]
                        : [makeGoogleTask({ status: 'completed', hidden: true })],
                }),
            );

            const { tasks } = await source.fetchChanges({ tokens, cursor });

            const query = new URLSearchParams(mockHttp.get.mock.calls[1][0].split('?')[1]);
            expect(query.get('updatedMin')).toBe(cursor);
            expect(query.get('showHidden')).toBe('true');
            expect(tasks[0]?.status).toBe('done');
        });

        it('returns a cursor from before the fetch began', async () => {
            mockHttp.get.mockResolvedValue({ items: [] });
            const before = Date.now();

            const { cursor } = await source.fetchChanges({ tokens, cursor: null });

            expect(new Date(cursor).getTime()).toBeLessThan(before);
        });
    });

    describe('createTask', () => {
        it('creates a task in the first list and returns RemoteTask', async () => {
            mockHttp.get.mockResolvedValue({ items: [listA] });
            mockHttp.post.mockResolvedValue(makeGoogleTask({ id: 'new-task', title: 'New Task' }));

            const task = await source.createTask(tokens, { title: 'New Task' });

            expect(mockHttp.post).toHaveBeenCalledWith(
                '/lists/list-a/tasks',
                { title: 'New Task', notes: '', due: undefined },
                { Authorization: `Bearer ${tokens.accessToken}` },
            );
            expect(task.sourceId).toBe('list-a:new-task');
            expect(task.title).toBe('New Task');
        });

        it('throws when no task lists exist', async () => {
            mockHttp.get.mockResolvedValue({ items: [] });

            await expect(source.createTask(tokens, { title: 'Task' })).rejects.toThrow('No Google Task lists found');
        });
    });

    describe('updateTask', () => {
        it.each([
            { changes: { title: 'Updated' }, sent: { title: 'Updated' } },
            { changes: { description: null, due: null }, sent: { notes: '', due: null } },
            { changes: { status: 'done' as const }, sent: { status: 'completed' } },
            { changes: { status: 'open' as const }, sent: { status: 'needsAction' } },
        ])('sends $changes as $sent', async ({ changes, sent }) => {
            mockHttp.patch.mockResolvedValue({});

            await source.updateTask({ tokens, sourceId: 'list-a:task-1', changes });

            expect(mockHttp.patch).toHaveBeenCalledWith('/lists/list-a/tasks/task-1', sent, authHeader);
        });
    });

    it('toSourceFields drops the time of day Google cannot hold', () => {
        const due = { date: new Date('2026-06-01T09:30:00Z'), timezone: 'Europe/London', recurrence: null };

        expect(source.toSourceFields({ due } as TaskFields).due).toEqual({
            date: new Date('2026-06-01T00:00:00Z'),
            timezone: null,
            recurrence: null,
        });
    });

    describe('deleteTask', () => {
        it('sends DELETE to the correct list/task', async () => {
            mockHttp.delete.mockResolvedValue(undefined);

            await source.deleteTask(tokens, 'list-a:task-1');

            expect(mockHttp.delete).toHaveBeenCalledWith('/lists/list-a/tasks/task-1', {
                Authorization: `Bearer ${tokens.accessToken}`,
            });
        });
    });
});
