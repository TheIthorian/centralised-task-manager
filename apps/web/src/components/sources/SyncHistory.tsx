import { useId } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Skeleton } from '@ctm/ui';
import { SyncWriteKind, SyncWriteStatus, type SyncWriteDto } from '@ctm/api-client';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { describeChange } from '../../lib/format-sync-change.js';
import { formatDay, formatTime } from '../../lib/format-task.js';
import { useToast } from '../../toast/ToastContext.js';

type SyncHistoryProps = {
    connectionId: string;
    /** The source's display name. */
    source: string;
};

/** What Central has sent to an account lately and what it settled, each of which can be undone. */
export function SyncHistory({ connectionId, source }: SyncHistoryProps): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const headingId = useId();
    const writes = useQuery({
        queryKey: ['connectors', connectionId, 'writes'],
        queryFn: () => api.listSyncWrites({ connectionId }),
    });
    const undo = useMutation({
        mutationFn: (writeId: string) => api.undoSyncWrite({ connectionId, writeId }),
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['connectors', connectionId, 'writes'] }),
                queryClient.invalidateQueries({ queryKey: ['tasks'] }),
            ]);
            showToast({ title: t('connections.history.undone') });
        },
    });

    return (
        <section aria-labelledby={headingId} className="flex flex-col gap-3 border-t border-hair pt-5">
            <h3 id={headingId} className="text-sm font-semibold text-fg">
                {t('connections.history.title')}
            </h3>

            {writes.isPending && <Skeleton rows={2} />}
            {writes.isError && (
                <Banner
                    tone="warn"
                    title={t('connections.history.loadFailed')}
                    body={getErrorMessage(writes.error, t('errors.tryAgain'))}
                />
            )}
            {undo.isError && (
                <Banner
                    tone="warn"
                    title={t('errors.generic')}
                    body={getErrorMessage(undo.error, t('errors.tryAgain'))}
                />
            )}
            {writes.data?.length === 0 && (
                <p className="text-[13px] text-muted">{t('connections.history.empty', { source })}</p>
            )}

            <ul className="flex flex-col">
                {writes.data?.map((write) => (
                    <HistoryEntry
                        key={write.id}
                        write={write}
                        source={source}
                        pending={undo.isPending && undo.variables === write.id}
                        disabled={undo.isPending}
                        onUndo={() => undo.mutate(write.id)}
                    />
                ))}
            </ul>
        </section>
    );
}

function HistoryEntry({
    write,
    source,
    pending,
    disabled,
    onUndo,
}: {
    write: SyncWriteDto;
    source: string;
    pending: boolean;
    disabled: boolean;
    onUndo: () => void;
}): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const locale = i18n.language;
    const date = new Date(write.createdAt);
    const summary = write.kind === SyncWriteKind.Conflict ? 'connections.history.kept' : 'connections.change.summary';
    const state =
        write.status === SyncWriteStatus.Applied
            ? t(`connections.history.kinds.${write.kind}`, { source })
            : t(`connections.history.statuses.${write.status}`);

    return (
        <li
            aria-disabled={pending || undefined}
            className="flex items-start gap-2 border-b border-hair py-2.5 last:border-b-0 aria-disabled:opacity-50"
        >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 break-words text-[13px] text-muted">
                <span className="text-sm font-medium text-fg">{write.title}</span>
                <span>
                    {state} ·{' '}
                    <time
                        dateTime={write.createdAt}
                    >{`${formatDay({ date, locale })} ${formatTime({ date, locale })}`}</time>
                </span>
                {write.changes.map((change) => (
                    <span key={change.field}>{t(summary, describeChange({ change, locale, t }))}</span>
                ))}
                {write.status === SyncWriteStatus.Failed && write.error && (
                    <span className="text-warn">{write.error}</span>
                )}
            </div>
            {write.status !== SyncWriteStatus.Undone && (
                <Button
                    variant="secondary"
                    onClick={onUndo}
                    disabled={disabled}
                    aria-label={t('connections.history.undoLabel', { title: write.title })}
                >
                    {t('connections.history.undo')}
                </Button>
            )}
        </li>
    );
}
