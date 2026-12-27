import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './AuthContext.js';
import { ToastProvider } from '../toast/ToastContext.js';

const store = vi.hoisted(() => ({
    loadOfflineCopy: vi.fn(),
    saveOfflineCopy: vi.fn(),
    deleteOfflineCopy: vi.fn(),
}));

vi.mock('../offline/offline-store.js', () => store);

const mockApi = {
    getAppConfig: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    clearTokens: vi.fn(),
    getAccessToken: vi.fn(),
};

vi.mock('../api/web-api-client.js', () => ({
    WebApiClient: vi.fn(
        class MockWebApiClient {
            constructor() {
                return mockApi;
            }
        },
    ),
}));

function TestConsumer(): React.JSX.Element {
    const { user, isLoading, isOffline, login, logout } = useAuth();

    return (
        <div>
            <span data-testid="user">{user ? user.email : 'none'}</span>
            <span data-testid="state">{isLoading ? 'loading' : isOffline ? 'offline' : 'online'}</span>
            <button onClick={() => void login('a@b.com', 'pass')}>Login</button>
            <button onClick={logout}>Logout</button>
        </div>
    );
}

const savedCopy = { user: { id: '1', email: 'a@b.com' }, tasks: [{ id: 't1' }], connectors: [], savedAt: 1_000 };
const session = { accessToken: 'acc', user: { id: '1', email: 'a@b.com' } };
const unreachable = { statusCode: 0, code: 'network', message: 'Network request failed.' };

function renderAuth({ offlineCopyEnabled = true }: { offlineCopyEnabled?: boolean } = {}): QueryClient {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
        <QueryClientProvider client={queryClient}>
            <ToastProvider>
                <AuthProvider offlineCopyEnabled={offlineCopyEnabled}>
                    <TestConsumer />
                </AuthProvider>
            </ToastProvider>
        </QueryClientProvider>,
    );

    return queryClient;
}

describe('AuthContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        store.loadOfflineCopy.mockResolvedValue(null);
        mockApi.refresh.mockRejectedValue({ statusCode: 401, code: 'unauthorized', message: 'Unauthorized' });
    });

    it('bootstraps the session from the refresh cookie on mount', async () => {
        mockApi.refresh.mockResolvedValueOnce({
            accessToken: 'acc',
            user: { id: '1', email: 'a@b.com' },
        });

        renderAuth();

        expect(await screen.findByText('a@b.com')).toBeInTheDocument();
        expect(mockApi.refresh).toHaveBeenCalledTimes(1);
    });

    it('treats a failed bootstrap refresh as logged out', async () => {
        renderAuth();

        await waitFor(() => expect(mockApi.refresh).toHaveBeenCalled());
        expect(screen.getByTestId('user').textContent).toBe('none');
    });

    it('writes no auth cookie on login', async () => {
        const user = userEvent.setup();

        mockApi.login.mockResolvedValueOnce({
            accessToken: 'acc',
            user: { id: '1', email: 'a@b.com' },
        });

        renderAuth();

        await user.click(screen.getByText('Login'));

        expect(await screen.findByText('a@b.com')).toBeInTheDocument();
        expect(document.cookie).not.toContain('ctm_');
    });

    it('calls the logout endpoint and clears the user', async () => {
        const user = userEvent.setup();

        mockApi.refresh.mockResolvedValueOnce({
            accessToken: 'acc',
            user: { id: '1', email: 'a@b.com' },
        });
        mockApi.logout.mockResolvedValueOnce(undefined);

        renderAuth();

        expect(await screen.findByText('a@b.com')).toBeInTheDocument();

        await user.click(screen.getByText('Logout'));

        expect(mockApi.logout).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.getByTestId('user').textContent).toBe('none'));
        expect(mockApi.clearTokens).toHaveBeenCalledTimes(1);
    });

    it('clears the local session even when the logout call fails', async () => {
        const user = userEvent.setup();

        mockApi.refresh.mockResolvedValueOnce({
            accessToken: 'acc',
            user: { id: '1', email: 'a@b.com' },
        });
        mockApi.logout.mockRejectedValueOnce(new Error('network error'));

        renderAuth();

        expect(await screen.findByText('a@b.com')).toBeInTheDocument();

        await user.click(screen.getByText('Logout'));

        expect(mockApi.logout).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.getByTestId('user').textContent).toBe('none'));
        expect(mockApi.clearTokens).toHaveBeenCalledTimes(1);
    });

    describe('without the server', () => {
        beforeEach(() => {
            mockApi.refresh.mockRejectedValue(unreachable);
            store.loadOfflineCopy.mockResolvedValue(savedCopy);
        });

        it.each([0, 502])('starts from the saved copy when the refresh fails with %i', async (statusCode) => {
            mockApi.refresh.mockRejectedValue({ ...unreachable, statusCode });
            const queryClient = renderAuth();

            expect(await screen.findByText('a@b.com')).toBeInTheDocument();
            expect(screen.getByTestId('state')).toHaveTextContent('offline');
            expect(queryClient.getQueryState(['tasks', 'open'])).toMatchObject({
                data: savedCopy.tasks,
                dataUpdatedAt: savedCopy.savedAt,
            });
            expect(store.deleteOfflineCopy).not.toHaveBeenCalled();
        });

        it('stays signed out when nothing is saved', async () => {
            store.loadOfflineCopy.mockResolvedValue(null);
            renderAuth();

            await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('online'));
            expect(screen.getByTestId('user')).toHaveTextContent('none');
        });

        it('confirms the session with the server once it is back', async () => {
            renderAuth();
            await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('offline'));

            mockApi.getAppConfig.mockResolvedValue({});
            mockApi.refresh.mockResolvedValue(session);
            window.dispatchEvent(new Event('online'));

            await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('online'));
            expect(screen.getByTestId('user')).toHaveTextContent('a@b.com');
        });

        it('signs out and removes the copy when the session turns out to have ended', async () => {
            renderAuth();
            await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('offline'));

            mockApi.getAppConfig.mockResolvedValue({});
            mockApi.refresh.mockRejectedValue({ statusCode: 401 });
            window.dispatchEvent(new Event('online'));

            await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
            expect(store.deleteOfflineCopy).toHaveBeenCalled();
        });

        it('finishes an offline sign-out on the next start instead of signing back in', async () => {
            mockApi.logout.mockRejectedValueOnce(unreachable);
            renderAuth();
            await screen.findByText('a@b.com');
            await userEvent.click(screen.getByText('Logout'));
            await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
            expect(store.deleteOfflineCopy).toHaveBeenCalled();
            cleanup();

            mockApi.refresh.mockReset().mockResolvedValue(session);
            mockApi.logout.mockResolvedValueOnce(undefined);
            renderAuth();

            await waitFor(() => expect(mockApi.logout).toHaveBeenCalledTimes(2));
            await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('online'));
            expect(mockApi.refresh).not.toHaveBeenCalled();
            expect(screen.getByTestId('user')).toHaveTextContent('none');
        });
    });

    it('saves tasks the server returns, and stops after signing out', async () => {
        mockApi.refresh.mockResolvedValueOnce(session);
        const queryClient = renderAuth();
        const fetchTasks = (): Promise<unknown> =>
            queryClient.fetchQuery({ queryKey: ['tasks', 'open'], queryFn: () => Promise.resolve([{ id: 't1' }]) });

        await screen.findByText('a@b.com');
        await fetchTasks();
        expect(store.saveOfflineCopy).toHaveBeenCalledWith(
            expect.objectContaining({ user: session.user, tasks: [{ id: 't1' }] }),
        );

        await userEvent.click(screen.getByText('Logout'));
        await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
        expect(queryClient.getQueryData(['tasks', 'open'])).toBeUndefined();

        store.saveOfflineCopy.mockClear();
        await fetchTasks();
        expect(store.saveOfflineCopy).not.toHaveBeenCalled();
    });

    it('signs out when another tab does', async () => {
        mockApi.refresh.mockResolvedValueOnce(session);
        renderAuth();
        await screen.findByText('a@b.com');

        window.dispatchEvent(new StorageEvent('storage', { key: 'ctm.signedOutAt', newValue: '1' }));

        await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
        expect(store.deleteOfflineCopy).toHaveBeenCalled();
    });

    it('keeps nothing on the device when the offline copy is off', async () => {
        mockApi.refresh.mockRejectedValue(unreachable);
        renderAuth({ offlineCopyEnabled: false });

        await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('online'));
        expect(store.loadOfflineCopy).not.toHaveBeenCalled();
        expect(store.deleteOfflineCopy).toHaveBeenCalled();
    });
});
