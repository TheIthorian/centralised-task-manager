import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { t } from 'i18next';
import { axe } from 'jest-axe';
import { ConflictWinner, ConnectorType, SyncMode, SyncWriteKind, SyncWriteStatus, TaskField } from '@ctm/api-client';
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
    getFreshAccessToken: vi.fn(async () => 'token-abc'),
    listConnectors: vi.fn(),
    getConnectorHealth: vi.fn(),
    listTasks: vi.fn(async () => []),
    disconnectConnector: vi.fn(async () => undefined),
    syncConnector: vi.fn(),
    getSyncJob: vi.fn(),
    listNotionDatabases: vi.fn(),
    setConnectionDetails: vi.fn(async () => undefined),
    updateSyncSettings: vi.fn(async () => undefined),
    previewSync: vi.fn(),
    listSyncWrites: vi.fn(),
    undoSyncWrite: vi.fn(async () => undefined),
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
        lastError: null,
        setupRequired: false,
        syncMode: SyncMode.TickOff,
        conflictWinner: ConflictWinner.Newest,
        writeAccess: true,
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
        pushed: 0,
        pushFailed: 0,
        type: 'task_sync',
        error: null,
        completedAt: null,
        ...overrides,
    };
}

describe('ConnectorsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.listConnectors.mockResolvedValue([]);
        mockApi.getConnectorHealth.mockResolvedValue([]);
        mockApi.listSyncWrites.mockResolvedValue([]);
    });

    // Regression: socket.io derives the namespace from the URI's pathname. `SyncGateway`
    // is on the default `/` namespace, so the client must ask for `/` and carry the proxy handshake through
    // `path` only — passing `config.apiUrl` (`/api`) here would request the
    // nonexistent `/api` namespace.
    it('connects to the default namespace via the proxied socket.io path', async () => {
        render(<ConnectorsPage />, { wrapper });

        await waitFor(() => {
            expect(mockIo).toHaveBeenCalledWith('/', expect.objectContaining({ path: '/api/socket.io' }));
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
        mockApi.getSyncJob.mockResolvedValue(syncJob());
        render(<ConnectorsPage />, { wrapper });

        await userEvent.click(await screen.findByRole('button', { name: /me@example\.com/ }));
        await userEvent.click(screen.getByRole('button', { name: t('connections.sync.now') }));
        expect(await screen.findByText(t('connections.sync.fetching'))).toBeInTheDocument();

        const onProgress = mockSocket.on.mock.calls.find(([event]) => event === 'sync:progress')?.[1];
        act(() => onProgress(syncJob({ status: 'done', synced: 3 })));

        expect(screen.getByText(t('connections.sync.done', { count: 3 }))).toBeInTheDocument();
    });

    it('finishes a sync whose progress events never arrive', async () => {
        mockApi.listConnectors.mockResolvedValue([connector()]);
        mockApi.syncConnector.mockResolvedValue(syncJob());
        mockApi.getSyncJob
            .mockResolvedValueOnce(syncJob({ status: 'running' }))
            .mockResolvedValue(syncJob({ status: 'done', synced: 3 }));
        render(<ConnectorsPage />, { wrapper });

        await userEvent.click(await screen.findByRole('button', { name: /me@example\.com/ }));
        await userEvent.click(screen.getByRole('button', { name: t('connections.sync.now') }));

        expect(
            await screen.findByText(t('connections.sync.done', { count: 3 }), {}, { timeout: 4000 }),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: t('connections.sync.now') })).toBeEnabled();
    });

    it('ignores an old update for a sync that has finished', async () => {
        mockApi.listConnectors.mockResolvedValue([connector()]);
        mockApi.syncConnector.mockResolvedValue(syncJob());
        mockApi.getSyncJob.mockResolvedValue(syncJob({ status: 'done', synced: 3 }));
        render(<ConnectorsPage />, { wrapper });

        await userEvent.click(await screen.findByRole('button', { name: /me@example\.com/ }));
        await userEvent.click(screen.getByRole('button', { name: t('connections.sync.now') }));
        await screen.findByText(t('connections.sync.done', { count: 3 }));

        const onProgress = mockSocket.on.mock.calls.find(([event]) => event === 'sync:progress')?.[1];
        act(() => onProgress(syncJob({ status: 'running' })));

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

    describe('sync settings', () => {
        const source = 'Todoist';
        const change = { field: TaskField.Title, before: 'Old', after: 'New' };
        const mode = (value: SyncMode): string => t(`connections.settings.modes.${value}.label`, { source });

        async function open(overrides: Partial<ConnectorAccountDto> = {}): Promise<HTMLElement> {
            mockApi.listConnectors.mockResolvedValue([connector({ accounts: [account(overrides)] })]);
            const { container } = render(<ConnectorsPage />, { wrapper });

            await userEvent.click(await screen.findByRole('button', { name: /me@example\.com/ }));

            return container;
        }

        it('shows what would be sent before allowing more, and sends nothing until confirmed', async () => {
            mockApi.previewSync.mockResolvedValue({
                mode: SyncMode.TwoWay,
                ready: true,
                total: 1,
                items: [{ taskId: 't1', title: 'New', changes: [change], heldBack: [] }],
            });
            const container = await open();

            await userEvent.click(screen.getByRole('radio', { name: mode(SyncMode.TwoWay) }));

            expect(await screen.findByText('Title: Old to New')).toBeInTheDocument();
            expect(mockApi.updateSyncSettings).not.toHaveBeenCalled();
            expect(await axe(container)).toHaveNoViolations();

            await userEvent.click(screen.getByRole('button', { name: t('connections.preview.confirm') }));

            expect(mockApi.updateSyncSettings).toHaveBeenCalledWith({
                connectionId: 'conn-1',
                settings: { mode: SyncMode.TwoWay, conflictWinner: ConflictWinner.Newest },
            });
        });

        it('cannot be turned on before the source has been read in full', async () => {
            mockApi.previewSync.mockResolvedValue({ mode: SyncMode.TwoWay, ready: false, total: 0, items: [] });
            await open();

            await userEvent.click(screen.getByRole('radio', { name: mode(SyncMode.TwoWay) }));

            await screen.findByText(t('connections.preview.notReady', { source }));
            expect(screen.getByRole('button', { name: t('connections.preview.confirm') })).toBeDisabled();
        });

        it('sends less at once, without asking', async () => {
            await open();

            await userEvent.click(screen.getByRole('radio', { name: mode(SyncMode.ReadOnly) }));

            expect(mockApi.previewSync).not.toHaveBeenCalled();
            expect(mockApi.updateSyncSettings).toHaveBeenCalledWith(
                expect.objectContaining({ settings: expect.objectContaining({ mode: SyncMode.ReadOnly }) }),
            );
        });

        it('asks a read-only sign-in to reconnect first', async () => {
            await open({ writeAccess: false, syncMode: SyncMode.ReadOnly });

            expect(screen.getByRole('radio', { name: mode(SyncMode.TwoWay) })).toBeDisabled();
            expect(screen.getByRole('button', { name: t('connections.reconnect.action') })).toBeEnabled();
        });

        it('undoes a change from the history', async () => {
            mockApi.listSyncWrites.mockResolvedValue([
                {
                    id: 'w1',
                    taskId: 't1',
                    title: 'New',
                    kind: SyncWriteKind.Conflict,
                    status: SyncWriteStatus.Applied,
                    changes: [change],
                    error: null,
                    createdAt: '2026-06-01T10:00:00.000Z',
                },
            ]);
            await open();

            expect(await screen.findByText('Title: kept New instead of Old')).toBeInTheDocument();
            await userEvent.click(
                screen.getByRole('button', { name: t('connections.history.undoLabel', { title: 'New' }) }),
            );

            expect(mockApi.undoSyncWrite).toHaveBeenCalledWith({ connectionId: 'conn-1', writeId: 'w1' });
        });
    });
});
