import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Select } from '@ctm/ui';
import { ConflictWinner, SyncMode, type ConnectorAccountDto, type SyncSettingsDto } from '@ctm/api-client';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { useToast } from '../../toast/ToastContext.js';
import { SyncPreview } from './SyncPreview.js';

/** In order of how much each lets Central change. */
const MODES = [SyncMode.ReadOnly, SyncMode.TickOff, SyncMode.TwoWay, SyncMode.MirrorOut];

export type SyncSettingsProps = {
    account: ConnectorAccountDto;
    /** The source's display name. */
    source: string;
    /** Another write to this connection is in flight. */
    busy: boolean;
    onReconnect: () => void;
};

/** What Central sends back to an account. Raising it shows what would be sent first. */
export function SyncSettings({ account, source, busy, onReconnect }: SyncSettingsProps): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const id = useId();
    const [proposed, setProposed] = useState<SyncMode | null>(null);
    const { connectionId, syncMode, conflictWinner, writeAccess } = account;
    const selected = proposed ?? syncMode;

    const preview = useQuery({
        queryKey: ['connectors', connectionId, 'preview', proposed],
        queryFn: () => api.previewSync({ connectionId, mode: selected }),
        enabled: proposed !== null,
        // An old answer would show what was waiting before the latest edits.
        gcTime: 0,
    });
    const save = useMutation({
        mutationFn: (settings: SyncSettingsDto) => api.updateSyncSettings({ connectionId, settings }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['connectors'] });
            setProposed(null);
            showToast({ title: t('connections.settings.saved') });
        },
    });
    const disabled = busy || save.isPending;
    const error = save.error ?? preview.error;

    const choose = (mode: SyncMode): void => {
        save.reset();

        if (mode === syncMode) {
            setProposed(null);
        } else if (MODES.indexOf(mode) > MODES.indexOf(syncMode)) {
            setProposed(mode);
        } else {
            setProposed(null);
            save.mutate({ mode, conflictWinner });
        }
    };

    return (
        <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4 border-t border-hair pt-5">
            <h3 id={`${id}-title`} className="text-sm font-semibold text-fg">
                {t('connections.settings.title', { source })}
            </h3>

            {!writeAccess && (
                <Banner
                    tone="info"
                    title={t('connections.settings.needsAccess.title', { source })}
                    body={t('connections.settings.needsAccess.body')}
                    action={
                        <Button onClick={onReconnect} disabled={busy} className="mt-1.5 self-start">
                            {t('connections.reconnect.action')}
                        </Button>
                    }
                />
            )}

            <div role="radiogroup" aria-labelledby={`${id}-title`} className="flex flex-col gap-1">
                {MODES.map((mode) => (
                    <label
                        key={mode}
                        className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-ctm py-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
                    >
                        <input
                            type="radio"
                            name={`${id}-mode`}
                            checked={mode === selected}
                            disabled={disabled || (!writeAccess && mode !== SyncMode.ReadOnly)}
                            onChange={() => choose(mode)}
                            aria-labelledby={`${id}-${mode}`}
                            aria-describedby={`${id}-${mode}-hint`}
                            className="mt-0.5 size-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        />
                        <span className="flex flex-col gap-0.5">
                            <span id={`${id}-${mode}`} className="text-sm font-medium text-fg">
                                {t(`connections.settings.modes.${mode}.label`, { source })}
                            </span>
                            <span id={`${id}-${mode}-hint`} className="text-[13px] text-muted">
                                {t(`connections.settings.modes.${mode}.hint`, { source })}
                            </span>
                        </span>
                    </label>
                ))}
            </div>

            {proposed && (
                <SyncPreview
                    preview={preview.data}
                    loading={preview.isPending}
                    source={source}
                    disabled={disabled}
                    onConfirm={() => save.mutate({ mode: proposed, conflictWinner })}
                    onCancel={() => setProposed(null)}
                />
            )}

            {selected !== SyncMode.MirrorOut && (
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${id}-winner`} className="text-[13px] font-medium text-fg">
                        {t('connections.settings.winner.label')}
                    </label>
                    <Select
                        id={`${id}-winner`}
                        value={conflictWinner}
                        disabled={disabled}
                        onChange={(event) =>
                            save.mutate({ mode: syncMode, conflictWinner: event.target.value as ConflictWinner })
                        }
                    >
                        {Object.values(ConflictWinner).map((winner) => (
                            <option key={winner} value={winner}>
                                {t(`connections.settings.winner.${winner}`, { source })}
                            </option>
                        ))}
                    </Select>
                </div>
            )}

            <p className="text-[13px] text-muted">{t('connections.settings.newTasksStay')}</p>

            {error && (
                <Banner tone="warn" title={t('errors.generic')} body={getErrorMessage(error, t('errors.tryAgain'))} />
            )}
        </section>
    );
}
