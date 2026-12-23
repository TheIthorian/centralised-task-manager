import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { t } from 'i18next';
import { axe } from 'jest-axe';
import { ConnectorType } from '@ctm/api-client';
import type { ConnectorAccountDto, ConnectorStatusDto, TaskSyncJobDto } from '@ctm/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { ConnectorsPage } from './ConnectorsPage.js';
import { ToastProvider } from '../toast/ToastContext.js';

const mockSocket = { on: vi.fn(), disconnect: vi.fn() };
const mockIo = vi.fn(() => mockSocket);

vi.mock('socket.io-client', () => ({
    io: (...args: unknown[]) => mockIo(...args),
}));

const mockApi = {
    getAccessToken: vi.fn(() => 'token-abc'),
    listConnectors: vi.fn(),
    getConnectorHealth: vi.fn(),
    listTasks: vi.fn(async () => []),
    disconnectConnector: vi.fn(async () => undefined),
    syncConnector: vi.fn(),
    listNotionDatabases: vi.fn(),
    setConnectionDetails: vi.fn(async () => undefined),
};

vi.mock('../auth/AuthContext.js', () => ({
    useAuth: () => ({ api: mockApi }),
}));

function wrapper({ children, path = '/' }: { children: React.ReactNode; path?: string }): React.JSX.Element {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return (
        <MemoryRouter initialEntries={[path]}>
            <QueryClientProvider client={qc}>
                <ToastProvider>{children}</ToastProvider>
            </QueryClientProvider>
        </MemoryRouter>
    );
}

function account(overrides: Partial<ConnectorAccountDto> = {}): ConnectorAccountDto {
    return {
        connectionId: 'conn-1',
        externalAccountId: 'ext-1',
        email: 'me@example.com',
        label: null,
        setupRequired: false,
        ...overrides,
    };
}

function connector(overrides: Partial<ConnectorStatusDto> = {}): ConnectorStatusDto {
    return {
        source: 'todoist',
        connectorType: ConnectorType.TaskSync,
        connectionSchema: {},
        accounts: [account()],
        ...overrides,
    };
}

function syncJob(overrides: Partial<TaskSyncJobDto> = {}): TaskSyncJobDto {
    return {
        id: 'job-1',
        connectionId: 'conn-1',
        source: 'todoist',
        status: 'queued',
        stage: 'fetching',
        synced: 0,
        skipped: 0,
        droppedOverQuota: 0,
        type: 'task_sync',
        error: null,
        completedAt: null,
        ...overrides,
    };
}

describe('ConnectorsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.getAccessToken.mockReturnValue('token-abc');
        mockApi.listConnectors.mockResolvedValue([]);
        mockApi.getConnectorHealth.mockResolvedValue([]);
    });

    // Regression: socket.io derives the namespace from the URI's pathname. `SyncGateway`
    // is on the default `/` namespace, so the client must connect with no namespace
    // argument (implicit same-origin default) and carry the proxy handshake through
    // `path` only — passing `config.apiUrl` (`/api`) here would request the
    // nonexistent `/api` namespace.
    it('connects to the default namespace via the proxied socket.io path', async () => {
        render(<ConnectorsPage />, { wrapper });

        await waitFor(() => {
            expect(mockIo).toHaveBeenCalledWith({
                path: '/api/socket.io',
                auth: { token: 'token-abc' },
                transports: ['websocket'],
            });
        });
    });

    it('opens an account to disconnect it, and asks first', async () => {
        mockApi.listConnectors.mockResolvedValue([connector()]);
        const { container } = render(<ConnectorsPage />, { wrapper });

        await userEvent.click(await screen.findByRole('button', { name: /me@example\.com/ }));
        expect(await axe(container)).toHaveNoViolations();

        await userEvent.click(screen.getByRole('button', { name: t('connections.disconnect.action') }));
        expect(mockApi.disconnectConnector).not.toHaveBeenCalled();

        await userEvent.click(screen.getByRole('button', { name: t('connections.disconnect.confirm') }));
        expect(mockApi.disconnectConnector).toHaveBeenCalledWith({ connectionId: 'conn-1' });
        await waitFor(() => expect(mockApi.listConnectors).toHaveBeenCalledTimes(2));
    });

    it('offers to reconnect an account the provider has signed out', async () => {
        mockApi.listConnectors.mockResolvedValue([connector()]);
        mockApi.getConnectorHealth.mockResolvedValue([{ source: 'todoist', connectionId: 'conn-1', healthy: false }]);
        render(<ConnectorsPage />, { wrapper });

        await userEvent.click(await screen.findByRole('button', { name: new RegExp(t('nav.needsReconnect')) }));

        expect(screen.getByRole('button', { name: t('connections.reconnect.action') })).toBeEnabled();
        expect(screen.queryByRole('button', { name: t('connections.sync.now') })).not.toBeInTheDocument();
    });

    it('follows a sync to its result', async () => {
        mockApi.listConnectors.mockResolvedValue([connector()]);
        mockApi.syncConnector.mockResolvedValue(syncJob());
        render(<ConnectorsPage />, { wrapper });

        await userEvent.click(await screen.findByRole('button', { name: /me@example\.com/ }));
        await userEvent.click(screen.getByRole('button', { name: t('connections.sync.now') }));
        expect(await screen.findByText(t('connections.sync.fetching'))).toBeInTheDocument();

        const onProgress = mockSocket.on.mock.calls.find(([event]) => event === 'sync:progress')?.[1];
        act(() => onProgress(syncJob({ status: 'done', synced: 3 })));

        expect(screen.getByText(t('connections.sync.done', { count: 3 }))).toBeInTheDocument();
    });

    it('picks up setting Notion up where the sign-in redirect left off', async () => {
        mockApi.listConnectors.mockResolvedValue([
            connector({ source: 'notion', accounts: [account({ setupRequired: true })] }),
        ]);
        mockApi.listNotionDatabases.mockResolvedValue([{ id: 'db-1', name: 'Home' }]);
        render(<ConnectorsPage />, {
            wrapper: ({ children }) => wrapper({ children, path: '/?connected=notion&setup=required' }),
        });

        const choices = await screen.findByRole('group', { name: t('connections.notion.question') });
        await userEvent.click(within(choices).getByRole('radio', { name: 'Home' }));
        await userEvent.click(screen.getByRole('button', { name: t('connections.notion.use') }));

        expect(mockApi.setConnectionDetails).toHaveBeenCalledWith({
            connectionId: 'conn-1',
            details: { databaseId: 'db-1' },
        });
    });

    it('shows why the provider refused, until dismissed', async () => {
        render(<ConnectorsPage />, {
            wrapper: ({ children }) => wrapper({ children, path: '/?error=Access%20denied' }),
        });

        expect(await screen.findByText('Access denied')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: t('common.dismiss') }));
        expect(screen.queryByText('Access denied')).not.toBeInTheDocument();
    });
});
