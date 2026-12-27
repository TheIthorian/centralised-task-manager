import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiClientError } from '@ctm/api-client';
import { WebApiClient } from './web-api-client.js';

const mockApiClient = {
    login: vi.fn(),
    register: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    listTasks: vi.fn(),
};

vi.mock('@ctm/api-client', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@ctm/api-client')>();

    return {
        ...actual,
        CtmApiClient: vi.fn(
            class MockCtmApiClient {
                constructor() {
                    return mockApiClient;
                }
            },
        ),
    };
});

function buildClient(): WebApiClient {
    return new WebApiClient({
        baseUrl: '/api',
        accessToken: null,
        onTokens: vi.fn(),
        onUnauthorized: vi.fn(),
        onUnreachable: vi.fn(),
        onError: vi.fn(),
    });
}

describe('WebApiClient', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('hands the access token from login to the client so getAccessToken reflects it', async () => {
        mockApiClient.login.mockResolvedValueOnce({
            accessToken: 'login-token',
            user: { id: '1', email: 'a@b.com' },
        });

        const client = buildClient();

        expect(client.getAccessToken()).toBeNull();

        await client.login({ email: 'a@b.com', password: 'pw' });

        expect(client.getAccessToken()).toBe('login-token');
    });

    it('hands the access token from register to the client so getAccessToken reflects it', async () => {
        mockApiClient.register.mockResolvedValueOnce({
            accessToken: 'register-token',
            user: { id: '1', email: 'a@b.com' },
        });

        const client = buildClient();

        await client.register({ name: 'A', email: 'a@b.com', password: 'pw' });

        expect(client.getAccessToken()).toBe('register-token');
    });

    it('clearTokens drops the held access token', async () => {
        mockApiClient.login.mockResolvedValueOnce({
            accessToken: 'login-token',
            user: { id: '1', email: 'a@b.com' },
        });

        const client = buildClient();

        await client.login({ email: 'a@b.com', password: 'pw' });
        expect(client.getAccessToken()).toBe('login-token');

        client.clearTokens();

        expect(client.getAccessToken()).toBeNull();
    });

    it('two concurrent refresh() calls produce exactly one HTTP request', async () => {
        let resolveRefresh: (tokens: { accessToken: string; user: { id: string; email: string } }) => void;
        mockApiClient.refresh.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    resolveRefresh = resolve;
                }),
        );

        const client = buildClient();

        const first = client.refresh();
        const second = client.refresh();

        resolveRefresh!({ accessToken: 'refreshed-token', user: { id: '1', email: 'a@b.com' } });

        const [firstResult, secondResult] = await Promise.all([first, second]);

        expect(mockApiClient.refresh).toHaveBeenCalledTimes(1);
        expect(firstResult.accessToken).toBe('refreshed-token');
        expect(secondResult.accessToken).toBe('refreshed-token');
        expect(client.getAccessToken()).toBe('refreshed-token');
    });

    it('a refresh() call after the in-flight one resolves starts a new request', async () => {
        mockApiClient.refresh
            .mockResolvedValueOnce({ accessToken: 'first-token', user: { id: '1', email: 'a@b.com' } })
            .mockResolvedValueOnce({ accessToken: 'second-token', user: { id: '1', email: 'a@b.com' } });

        const client = buildClient();

        await client.refresh();
        await client.refresh();

        expect(mockApiClient.refresh).toHaveBeenCalledTimes(2);
        expect(client.getAccessToken()).toBe('second-token');
    });

    describe('proactive refresh', () => {
        it('refreshes before the request when the access token is about to expire', async () => {
            mockApiClient.login.mockResolvedValueOnce({
                accessToken: 'short-lived',
                expiresIn: 10,
                user: { id: '1', email: 'a@b.com' },
            });
            mockApiClient.refresh.mockResolvedValueOnce({
                accessToken: 'renewed',
                expiresIn: 120,
                user: { id: '1', email: 'a@b.com' },
            });
            mockApiClient.listTasks.mockResolvedValueOnce([]);

            const client = buildClient();

            await client.login({ email: 'a@b.com', password: 'pw' });
            await client.listTasks();

            expect(mockApiClient.refresh).toHaveBeenCalledTimes(1);
            expect(client.getAccessToken()).toBe('renewed');
        });

        it('refreshes an expiring token before handing it out for a live connection', async () => {
            const user = { id: '1', email: 'a@b.com' };
            mockApiClient.login.mockResolvedValueOnce({ accessToken: 'short-lived', expiresIn: 10, user });
            mockApiClient.refresh.mockResolvedValueOnce({ accessToken: 'renewed', expiresIn: 120, user });

            const client = buildClient();

            await client.login({ email: 'a@b.com', password: 'pw' });

            expect(await client.getFreshAccessToken()).toBe('renewed');
        });

        it('does not refresh while the access token is still fresh', async () => {
            mockApiClient.login.mockResolvedValueOnce({
                accessToken: 'fresh',
                expiresIn: 120,
                user: { id: '1', email: 'a@b.com' },
            });
            mockApiClient.listTasks.mockResolvedValueOnce([]);

            const client = buildClient();

            await client.login({ email: 'a@b.com', password: 'pw' });
            await client.listTasks();

            expect(mockApiClient.refresh).not.toHaveBeenCalled();
            expect(client.getAccessToken()).toBe('fresh');
        });

        it('falls through to the request when the proactive refresh fails', async () => {
            mockApiClient.login.mockResolvedValueOnce({
                accessToken: 'short-lived',
                expiresIn: 10,
                user: { id: '1', email: 'a@b.com' },
            });
            mockApiClient.refresh.mockRejectedValueOnce(new Error('network down'));
            mockApiClient.listTasks.mockResolvedValueOnce([]);

            const client = buildClient();

            await client.login({ email: 'a@b.com', password: 'pw' });

            await expect(client.listTasks()).resolves.toEqual([]);
            expect(mockApiClient.listTasks).toHaveBeenCalledTimes(1);
        });

        it('does not refresh proactively when no expiry is known', async () => {
            mockApiClient.listTasks.mockResolvedValueOnce([]);

            const client = buildClient();

            await client.listTasks();

            expect(mockApiClient.refresh).not.toHaveBeenCalled();
        });
    });

    it('keeps the session when the refresh behind a 401 gets no answer', async () => {
        const [onUnauthorized, onUnreachable] = [vi.fn(), vi.fn()];
        const client = new WebApiClient({
            baseUrl: '/api',
            accessToken: 'acc',
            onTokens: vi.fn(),
            onUnauthorized,
            onUnreachable,
            onError: vi.fn(),
        });
        const failure = (statusCode: number): ApiClientError =>
            new ApiClientError({ message: 'failed', statusCode, method: 'GET', path: '/tasks' });

        mockApiClient.listTasks.mockRejectedValue(failure(401));
        mockApiClient.refresh.mockRejectedValueOnce(failure(0));
        await expect(client.listTasks()).rejects.toMatchObject({ code: 'network' });
        expect(onUnauthorized).not.toHaveBeenCalled();
        expect(onUnreachable).toHaveBeenCalledTimes(1);

        mockApiClient.refresh.mockRejectedValueOnce(failure(401));
        await expect(client.listTasks()).rejects.toMatchObject({ code: 'unauthorized' });
        expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
});
