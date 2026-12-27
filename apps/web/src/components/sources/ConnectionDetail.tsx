import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, BrandIcon, Button, Icon } from '@ctm/ui';
import { ConnectorType } from '@ctm/api-client';
import type { ConnectorAccountDto, ConnectorStatusDto, TaskSyncJobDto } from '@ctm/api-client';
import { accountName, ConnectionProblem } from '../../lib/connection-status.js';
import { getSourceBrand, getSourceLabel } from '../../lib/source-labels.js';
import { ICON_BUTTON_CLASS } from '../layout/icon-button.js';
import { NotionDatabasePicker } from './NotionDatabasePicker.js';
import { SyncHistory } from './SyncHistory.js';
import { SyncSettings } from './SyncSettings.js';

export type ConnectionDetailProps = {
    connector: ConnectorStatusDto;
    account: ConnectorAccountDto;
    problem: ConnectionProblem | null;
    job?: TaskSyncJobDto;
    /** A write to this connection is in flight. */
    busy: boolean;
    headingId: string;
    onClose: () => void;
    onReconnect: () => void;
    onSync: () => void;
    onCancelSync: (jobId: string) => void;
    onTest: () => void;
    onDisconnect: () => void;
    onSetUp: () => void;
};

/** One connected account: what state it is in, and everything that can be done to it. */
export function ConnectionDetail({
    connector,
    account,
    problem,
    job,
    busy,
    headingId,
    onClose,
    onReconnect,
    onSync,
    onCancelSync,
    onTest,
    onDisconnect,
    onSetUp,
}: ConnectionDetailProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const [confirming, setConfirming] = useState(false);
    const brand = getSourceBrand(connector.source);
    const source = getSourceLabel(connector.source);
    const isTaskSync = connector.connectorType === ConnectorType.TaskSync;
    const syncing = job?.status === 'queued' || job?.status === 'running';

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
            <div className="flex items-start gap-3">
                {brand && <BrandIcon brand={brand} size={26} />}
                <div className="min-w-0 flex-1">
                    <h2 id={headingId} className="text-base font-semibold text-fg">
                        {source}
                    </h2>
                    <p className="break-words text-sm text-muted">{accountName(account)}</p>
                </div>
                <button type="button" onClick={onClose} aria-label={t('common.close')} className={ICON_BUTTON_CLASS}>
                    <Icon name="close" />
                </button>
            </div>

            {problem === ConnectionProblem.NeedsSetup && (
                <NotionDatabasePicker connectionId={account.connectionId} onSaved={onSetUp} />
            )}

            {problem === ConnectionProblem.NeedsReconnect && (
                <Banner
                    tone="warn"
                    title={t('connections.reconnect.title', { source })}
                    body={t('connections.reconnect.body')}
                    action={
                        <Button onClick={onReconnect} disabled={busy} className="mt-1.5 self-start">
                            {t('connections.reconnect.action')}
                        </Button>
                    }
                />
            )}

            {isTaskSync && problem === null && (
                <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-fg">
                        {account.lastSynced
                            ? t('connections.lastRefreshed', {
                                  when: new Intl.DateTimeFormat(i18n.language, {
                                      weekday: 'short',
                                      day: 'numeric',
                                      month: 'short',
                                      hour: 'numeric',
                                      minute: '2-digit',
                                  }).format(new Date(account.lastSynced)),
                              })
                            : t('connections.neverRefreshed')}
                    </p>
                    {syncing && job ? (
                        <Button variant="secondary" onClick={() => onCancelSync(job.id)} disabled={busy}>
                            {t('connections.sync.cancel')}
                        </Button>
                    ) : (
                        <Button variant="secondary" onClick={onSync} disabled={busy}>
                            {t('connections.sync.now')}
                        </Button>
                    )}
                    <SyncResult job={job} source={source} />
                </div>
            )}

            {isTaskSync && problem === null && (
                <>
                    <SyncSettings account={account} source={source} busy={busy} onReconnect={onReconnect} />
                    <SyncHistory connectionId={account.connectionId} source={source} />
                </>
            )}

            {!isTaskSync && (
                <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-fg">{t('connections.messagesHint', { source })}</p>
                    <Button variant="secondary" onClick={onTest} disabled={busy}>
                        {t('connections.test')}
                    </Button>
                </div>
            )}

            <div className="flex flex-col items-start gap-3 border-t border-hair pt-5">
                {confirming && (
                    <p role="status" className="text-sm text-fg">
                        {isTaskSync
                            ? t('connections.disconnect.confirmTasks', { source })
                            : t('connections.disconnect.confirmMessages', { source })}
                    </p>
                )}
                <div className="flex gap-2">
                    <Button
                        variant="danger"
                        disabled={busy || syncing}
                        onClick={() => (confirming ? onDisconnect() : setConfirming(true))}
                    >
                        {confirming ? t('connections.disconnect.confirm') : t('connections.disconnect.action')}
                    </Button>
                    {confirming && (
                        <Button variant="secondary" onClick={() => setConfirming(false)}>
                            {t('common.cancel')}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}

function SyncResult({ job, source }: { job?: TaskSyncJobDto; source: string }): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <div aria-live="polite" className="flex flex-col gap-1 text-sm text-muted">
            {(job?.status === 'queued' || job?.status === 'running') && <p>{t(progressKey(job.stage))}</p>}
            {job?.status === 'failed' && (
                <p className="text-warn">
                    {t('connections.sync.failed')} {job.error}
                </p>
            )}
            {job?.status === 'done' && (
                <>
                    <p>{t('connections.sync.done', { count: job.synced })}</p>
                    {job.skipped > 0 && <p>{t('connections.sync.skipped', { count: job.skipped })}</p>}
                    {job.pushed > 0 && <p>{t('connections.sync.pushed', { count: job.pushed, source })}</p>}
                    {job.pushFailed > 0 && (
                        <p className="text-warn">
                            {t('connections.sync.pushFailed', { count: job.pushFailed, source })}
                        </p>
                    )}
                    {job.droppedOverQuota > 0 && (
                        <p className="text-warn">{t('connections.sync.overLimit', { count: job.droppedOverQuota })}</p>
                    )}
                </>
            )}
        </div>
    );
}

function progressKey(
    stage: TaskSyncJobDto['stage'],
): 'connections.sync.saving' | 'connections.sync.sending' | 'connections.sync.fetching' {
    switch (stage) {
        case 'upserting':
            return 'connections.sync.saving';
        case 'pushing':
            return 'connections.sync.sending';
        case 'fetching':
        case null:
            return 'connections.sync.fetching';
    }
}
