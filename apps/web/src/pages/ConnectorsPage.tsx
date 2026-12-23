import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { ConnectorType } from '@ctm/api-client';
import type { ConnectorStatusDto, ConnectorHealthDto, TaskSyncJobDto } from '@ctm/api-client';
import { Banner } from '@ctm/ui';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from '../toast/ToastContext.js';
import { SourceCard } from '../components/sources/SourceCard.js';
import { NotionSetupModal } from '../components/sources/NotionSetupModal.js';
import { McpConnectorCard } from '../components/sources/McpConnectorCard.js';

/** Settings sub-page: connected task sources. */
export function ConnectorsPage(): React.JSX.Element {
    const qc = useQueryClient();
    const { api } = useAuth();
    const { showToast } = useToast();
    const [searchParams, setSearchParams] = useSearchParams();
    const [banner, setBanner] = useState<string | null>(null);
    const [syncJobs, setSyncJobs] = useState<Map<string, TaskSyncJobDto>>(new Map());
    const socketRef = useRef<Socket | null>(null);

    const {
        data: connectors = [],
        isLoading,
        isError,
        error,
    } = useQuery({
        queryKey: ['connectors'],
        queryFn: () => api.listConnectors(),
    });

    const { data: appConfig } = useQuery({
        queryKey: ['app-config'],
        queryFn: () => api.getAppConfig(),
        staleTime: Infinity,
    });

    const { data: healthResults = [], isLoading: isHealthLoading } = useQuery({
        queryKey: ['connectors', 'health'],
        queryFn: () => api.getConnectorHealth(),
        enabled: connectors.some((c) => c.accounts.length > 0),
    });

    const healthByConnection = new Map<string, ConnectorHealthDto>(
        healthResults.map((h: ConnectorHealthDto) => [h.connectionId, h]),
    );

    // WebSocket connection — opens once, cleans up on unmount. `api` is stable across
    // renders (memoised in AuthProvider), so this effect does not tear down and
    // reconnect the socket on every render.
    useEffect(() => {
        // No URI argument — socket.io derives the namespace from a URI's pathname, and
        // `io(config.apiUrl)` (`/api`) would ask for namespace `/api`, which does not
        // exist (`SyncGateway` is on the default `/`). Omitting the URI connects to the
        // current origin's default namespace; `path` still routes the handshake through
        // the proxy.
        const socket = io({
            path: '/api/socket.io',
            auth: { token: api.getAccessToken() },
            transports: ['websocket'],
        });

        socket.on('sync:progress', (job: TaskSyncJobDto) => {
            setSyncJobs((prev) => new Map(prev).set(job.connectionId, job));

            if (job.status === 'done') {
                void qc.invalidateQueries({ queryKey: ['tasks'] });
                void qc.invalidateQueries({ queryKey: ['connectors'] });
            }
        });

        socketRef.current = socket;

        return () => {
            socket.disconnect();
        };
    }, [api]);

    const connectMutation = useMutation({
        mutationFn: async (source: string) => {
            const url = await api.getConnectorAuthUrl({ source });
            window.location.href = url;
        },
    });

    const disconnectMutation = useMutation({
        mutationFn: (connectionId: string) => api.disconnectConnector({ connectionId }),
        onSuccess: (_data, connectionId) => {
            qc.setQueryData<ConnectorStatusDto[]>(['connectors'], (prev = []) =>
                prev.map((c) => ({ ...c, accounts: c.accounts.filter((a) => a.connectionId !== connectionId) })),
            );
        },
    });

    const syncMutation = useMutation({
        mutationFn: (connectionId: string) => api.syncConnector({ connectionId }),
        onSuccess: (job) => {
            setSyncJobs((prev) => new Map(prev).set(job.connectionId, job));
        },
    });

    const cancelSyncMutation = useMutation({
        mutationFn: ({ connectionId, jobId }: { connectionId: string; jobId: string }) =>
            api.cancelSyncJob({ connectionId, jobId }),
        onError: (err) => {
            setBanner(getErrorMessage(err, 'Failed to cancel sync.'));
        },
    });

    const testChannelMutation = useMutation({
        mutationFn: (source: string) => api.testNotificationChannel({ channel: source }),
        onSuccess: (_data, source) => {
            showToast({ title: 'Test notification sent', description: `Sent via ${source}.` });
        },
        onError: (err) => {
            setBanner(getErrorMessage(err, 'Failed to send test notification.'));
        },
    });

    const [setupConnectionId, setSetupConnectionId] = useState<string | null>(null);
    const [pendingSetupSource, setPendingSetupSource] = useState<string | null>(null);

    // Post-OAuth redirect only names the source; resolve the connection needing setup once connectors load.
    useEffect(() => {
        if (!pendingSetupSource) return;

        const connector = connectors.find((c) => c.source === pendingSetupSource);
        const account = connector?.accounts.find((a) => a.setupRequired);

        if (account) {
            setSetupConnectionId(account.connectionId);
            setPendingSetupSource(null);
        }
    }, [pendingSetupSource, connectors]);

    useEffect(() => {
        const connected = searchParams.get('connected');
        const setup = searchParams.get('setup');
        const errorParam = searchParams.get('error');

        if (connected && setup === 'required') {
            setPendingSetupSource(connected);
            setSearchParams({}, { replace: true });
        } else if (connected) {
            showToast({ title: 'Connected', description: `${connected} connected successfully.` });
            setSearchParams({}, { replace: true });
        } else if (errorParam) {
            setBanner(errorParam);
            setSearchParams({}, { replace: true });
        }
    }, []);

    const isPending =
        connectMutation.isPending ||
        disconnectMutation.isPending ||
        syncMutation.isPending ||
        cancelSyncMutation.isPending ||
        testChannelMutation.isPending;

    return (
        <div className="p-4 md:p-6 max-w-2xl">
            <div className="mb-6">
                <h1 className="text-2xl font-semibold tracking-tight text-fg">
                    Task Connectors
                </h1>
                <p className="text-muted font-medium text-sm mt-1">
                    Connect external task managers to sync your tasks here.
                </p>
            </div>

            {banner && (
                <div className="mb-4">
                    <Banner
                        tone="warn"
                        title="Something went wrong"
                        body={banner}
                        action={
                            <button
                                onClick={() => setBanner(null)}
                                className="self-start text-xs font-medium opacity-60 hover:opacity-100"
                            >
                                Dismiss
                            </button>
                        }
                    />
                </div>
            )}

            {isLoading && (
                <p className="font-medium text-muted uppercase text-sm tracking-wide">
                    Loading…
                </p>
            )}

            {isError && (
                <div className="border border-warn bg-warn-bg p-3 rounded-ctm">
                    <p className="text-warn font-medium text-sm">
                        {getErrorMessage(error, 'Failed to load sources. Is the API running?')}
                    </p>
                </div>
            )}

            {!isLoading &&
                !isError &&
                connectors.filter((c) => c.connectorType === ConnectorType.TaskSync).length === 0 && (
                    <div className="bg-primary border border-line p-6 text-center rounded-ctm">
                        <p className="font-semibold text-fg text-lg">No Sources Available.</p>
                        <p className="font-medium text-muted text-sm mt-1">
                            No integrations are configured on this server.
                        </p>
                    </div>
                )}

            {!isLoading &&
                !isError &&
                connectors.filter((c) => c.connectorType === ConnectorType.TaskSync).length > 0 && (
                    <div className="flex flex-col gap-3">
                        {connectors
                            .filter((c) => c.connectorType === ConnectorType.TaskSync)
                            .map((connector) => (
                                <SourceCard
                                    key={connector.source}
                                    connector={connector}
                                    onConnect={(source) => connectMutation.mutate(source)}
                                    onDisconnect={(connectionId) => disconnectMutation.mutate(connectionId)}
                                    onSync={(connectionId) => syncMutation.mutate(connectionId)}
                                    onCancelSync={(connectionId, jobId) =>
                                        cancelSyncMutation.mutate({ connectionId, jobId })
                                    }
                                    onConfigure={(connectionId) => setSetupConnectionId(connectionId)}
                                    syncJobs={syncJobs}
                                    isPending={isPending}
                                    healthByConnection={healthByConnection}
                                    isHealthLoading={isHealthLoading}
                                />
                            ))}
                    </div>
                )}

            <div className="mt-8 mb-6">
                <h2 className="text-lg font-semibold tracking-tight text-fg">
                    Notification Connectors
                </h2>
                <p className="text-muted font-medium text-sm mt-1">
                    Connect notification channels to receive alerts outside the app.
                </p>
            </div>

            <div className="flex flex-col gap-3">
                {connectors
                    .filter((c) => c.connectorType === ConnectorType.Notification)
                    .map((connector) => (
                        <SourceCard
                            key={connector.source}
                            connector={connector}
                            onConnect={(source) => connectMutation.mutate(source)}
                            onDisconnect={(connectionId) => disconnectMutation.mutate(connectionId)}
                            onSync={(connectionId) => syncMutation.mutate(connectionId)}
                            onCancelSync={(connectionId, jobId) =>
                                cancelSyncMutation.mutate({ connectionId, jobId })
                            }
                            onTest={(source) => testChannelMutation.mutate(source)}
                            syncJobs={syncJobs}
                            isPending={isPending}
                        />
                    ))}
            </div>

            <div className="mt-8 mb-6">
                <h2 className="text-lg font-semibold tracking-tight text-fg">
                    Data Connectors
                </h2>
                <p className="text-muted font-medium text-sm mt-1">
                    Let AI clients read and manage your tasks over MCP.
                </p>
            </div>

            <div className="flex flex-col gap-3">
                {appConfig && <McpConnectorCard mcpUrl={appConfig.mcpUrl} />}
            </div>

            {setupConnectionId && (
                <NotionSetupModal
                    connectionId={setupConnectionId}
                    onComplete={() => {
                        showToast({ title: 'Connected', description: 'Account connected successfully.' });
                        setSetupConnectionId(null);
                        void qc.invalidateQueries({ queryKey: ['connectors'] });
                    }}
                    onClose={() => {
                        setBanner('Setup cancelled. Notion was not fully configured.');
                        setSetupConnectionId(null);
                    }}
                />
            )}
        </div>
    );
}
