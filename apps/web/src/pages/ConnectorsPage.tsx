import { useEffect, useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Banner, Button, EmptyState, Sheet, Skeleton } from '@ctm/ui';
import { ConnectorType } from '@ctm/api-client';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { ConnectionDetail } from '../components/sources/ConnectionDetail.js';
import { ConnectionList } from '../components/sources/ConnectionList.js';
import { NARROW_QUERY, useMediaQuery } from '../hooks/useMediaQuery.js';
import { useOpenTasks } from '../hooks/useOpenTasks.js';
import { useSyncJobs } from '../hooks/useSyncJobs.js';
import { problemOf } from '../lib/connection-status.js';
import { getSourceLabel } from '../lib/source-labels.js';
import { useToast } from '../toast/ToastContext.js';

/** Settings: the accounts tasks come from and the channels messages go to. */
export function ConnectorsPage(): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const narrow = useMediaQuery(NARROW_QUERY);
    const headingId = useId();
    const { jobs, track } = useSyncJobs();
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [failure, setFailure] = useState<string | null>(null);
    const redirect = useOAuthResult();
    const { data: tasks = [] } = useOpenTasks();

    const connectorsQuery = useQuery({ queryKey: ['connectors'], queryFn: () => api.listConnectors() });
    const connectors = connectorsQuery.data ?? [];
    const { data: health = [] } = useQuery({
        queryKey: ['connectors', 'health'],
        queryFn: () => api.getConnectorHealth(),
        enabled: connectors.some((connector) => connector.accounts.length > 0),
    });

    const refresh = (): Promise<void> => queryClient.invalidateQueries({ queryKey: ['connectors'] });
    const onError = (error: Error): void => setFailure(getErrorMessage(error, t('errors.tryAgain')));
    const onMutate = (): void => setFailure(null);

    const connect = useMutation({
        mutationFn: async (source: string) => {
            window.location.href = await api.getConnectorAuthUrl({ source });
        },
        onMutate,
        onError,
    });
    const disconnect = useMutation({
        mutationFn: (connectionId: string) => api.disconnectConnector({ connectionId }),
        onMutate,
        onError,
        onSuccess: async () => {
            setSelectedId(null);
            showToast({ title: t('connections.disconnect.done') });
            await refresh();
        },
    });
    const sync = useMutation({
        mutationFn: (connectionId: string) => api.syncConnector({ connectionId }),
        onMutate,
        onError,
        onSuccess: track,
    });
    const cancelSync = useMutation({
        mutationFn: (params: { connectionId: string; jobId: string }) => api.cancelSyncJob(params),
        onMutate,
        onError,
    });
    const test = useMutation({
        mutationFn: (source: string) => api.testNotificationChannel({ channel: source }),
        onMutate,
        onError,
        onSuccess: (_result, source) =>
            showToast({ title: t('connections.testSent', { source: getSourceLabel(source) }) }),
    });

    const entries = connectors.flatMap((connector) => connector.accounts.map((account) => ({ connector, account })));

    // The provider sends people back knowing only which source they connected, so the account that
    // still needs a database is found once the list has loaded.
    const awaitingSetup = entries.find(
        ({ connector, account }) => connector.source === redirect.setupSource && account.setupRequired,
    )?.account.connectionId;

    useEffect(() => {
        if (awaitingSetup) setSelectedId(awaitingSetup);
    }, [awaitingSetup]);

    const selected = entries.find(({ account }) => account.connectionId === selectedId);
    const message = failure ?? redirect.error;
    const close = (): void => setSelectedId(null);

    const detail = selected && (
        <ConnectionDetail
            key={selected.account.connectionId}
            connector={selected.connector}
            account={selected.account}
            problem={problemOf({ account: selected.account, health })}
            job={jobs.get(selected.account.connectionId)}
            busy={
                connect.isPending ||
                disconnect.isPending ||
                sync.isPending ||
                cancelSync.isPending ||
                test.isPending
            }
            headingId={headingId}
            onClose={close}
            onReconnect={() => connect.mutate(selected.connector.source)}
            onSync={() => sync.mutate(selected.account.connectionId)}
            onCancelSync={(jobId) => cancelSync.mutate({ connectionId: selected.account.connectionId, jobId })}
            onTest={() => test.mutate(selected.connector.source)}
            onDisconnect={() => disconnect.mutate(selected.account.connectionId)}
            onSetUp={() => {
                showToast({ title: t('connections.connected', { source: getSourceLabel(selected.connector.source) }) });
                void refresh();
            }}
        />
    );

    const listProps = {
        health,
        selectedId,
        onSelect: setSelectedId,
        onConnect: (source: string) => connect.mutate(source),
        connecting: connect.isPending,
    };
    const taskSources = connectors.filter((connector) => connector.connectorType === ConnectorType.TaskSync);
    const channels = connectors.filter((connector) => connector.connectorType === ConnectorType.Notification);

    return (
        <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col gap-7 px-1 py-5 md:overflow-y-auto md:px-3">
                <p className="max-w-[60ch] px-3 text-sm text-muted">{t('connections.intro')}</p>

                {message && (
                    <div className="px-3">
                        <Banner
                            tone="warn"
                            title={t('errors.generic')}
                            body={message}
                            action={
                                <Button
                                    variant="secondary"
                                    className="mt-1.5 self-start"
                                    onClick={() => {
                                        setFailure(null);
                                        redirect.dismissError();
                                    }}
                                >
                                    {t('common.dismiss')}
                                </Button>
                            }
                        />
                    </div>
                )}

                {connectorsQuery.isPending && (
                    <div className="px-3">
                        <Skeleton rows={4} />
                    </div>
                )}

                {connectorsQuery.isError && (
                    <div className="px-3">
                        <Banner
                            tone="warn"
                            title={t('connections.loadFailed')}
                            body={getErrorMessage(connectorsQuery.error, t('errors.tryAgain'))}
                            action={
                                <Button
                                    variant="secondary"
                                    className="mt-1.5 self-start"
                                    onClick={() => void connectorsQuery.refetch()}
                                >
                                    {t('common.retry')}
                                </Button>
                            }
                        />
                    </div>
                )}

                {connectorsQuery.isSuccess && taskSources.length === 0 && (
                    <div className="px-3">
                        <EmptyState title={t('connections.none.title')} body={t('connections.none.body')} />
                    </div>
                )}

                {taskSources.length > 0 && (
                    <ConnectionList
                        {...listProps}
                        title={t('connections.tasksFrom')}
                        connectors={taskSources}
                        tasks={tasks}
                    />
                )}
                {channels.length > 0 && (
                    <ConnectionList {...listProps} title={t('connections.messagesTo')} connectors={channels} />
                )}
            </div>

            {narrow ? (
                <Sheet
                    open={detail !== undefined}
                    onClose={close}
                    labelledBy={headingId}
                    dragHandleLabel={t('common.close')}
                >
                    {detail}
                </Sheet>
            ) : (
                detail && (
                    <aside
                        aria-labelledby={headingId}
                        className="flex w-[400px] shrink-0 flex-col border-l border-hair"
                    >
                        {detail}
                    </aside>
                )
            )}
        </div>
    );
}

type OAuthResult = {
    /** The source just connected that still needs setting up. */
    setupSource: string | null;
    error: string | null;
    dismissError: () => void;
};

/** Reads what the provider's redirect said, once, then clears it so a reload does not repeat it. */
function useOAuthResult(): OAuthResult {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const [params, setParams] = useSearchParams();
    const [setupSource] = useState(() => (params.get('setup') === 'required' ? params.get('connected') : null));
    const [error, setError] = useState(() => params.get('error'));

    useEffect(() => {
        const connected = params.get('connected');

        if (!connected && !params.has('error')) return;

        if (connected && params.get('setup') !== 'required') {
            showToast({ title: t('connections.connected', { source: getSourceLabel(connected) }), dedupeKey: 'connected' });
        }

        setParams({}, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return { setupSource, error, dismissError: () => setError(null) };
}
