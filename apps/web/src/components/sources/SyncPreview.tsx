import { useTranslation } from 'react-i18next';
import { Button } from '@ctm/ui';
import type { SyncPreviewDto } from '@ctm/api-client';
import { describeChange } from '../../lib/format-sync-change.js';

const MAX_SHOWN = 5;

type SyncPreviewProps = {
    preview?: SyncPreviewDto;
    loading: boolean;
    source: string;
    disabled: boolean;
    onConfirm: () => void;
    onCancel: () => void;
};

/** What turning a mode on would send straight away, and the choice to go ahead. */
export function SyncPreview({
    preview,
    loading,
    source,
    disabled,
    onConfirm,
    onCancel,
}: SyncPreviewProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const shown = preview?.items.slice(0, MAX_SHOWN) ?? [];
    const sending = preview && preview.total > 0;

    return (
        <div className="flex flex-col gap-3 rounded-ctm border border-line bg-panel px-3.5 py-3">
            <h4 className="text-sm font-semibold text-fg">{t('connections.preview.title')}</h4>

            <div aria-live="polite" className="flex flex-col gap-2 text-[13px] text-fg">
                {loading && <p className="text-muted">{t('connections.preview.loading')}</p>}
                {preview && !preview.ready && <p>{t('connections.preview.notReady', { source })}</p>}
                {preview?.ready && !sending && <p>{t('connections.preview.none')}</p>}
                {preview?.ready && sending && (
                    <>
                        <p>{t('connections.preview.count', { count: preview.total, source })}</p>
                        <ul className="flex flex-col gap-2">
                            {shown.map((item) => (
                                <li key={item.taskId} className="break-words">
                                    <span className="font-medium">{item.title}</span>
                                    <ul className="text-muted">
                                        {item.changes.map((change) => (
                                            <li key={change.field}>
                                                {t(
                                                    'connections.change.summary',
                                                    describeChange({ change, locale: i18n.language, t }),
                                                )}
                                            </li>
                                        ))}
                                        {item.heldBack.map((field) => (
                                            <li key={field}>
                                                {t('connections.change.heldBack', {
                                                    field: t(`connections.change.fields.${field}`),
                                                })}
                                            </li>
                                        ))}
                                    </ul>
                                </li>
                            ))}
                        </ul>
                        {preview.total > shown.length && (
                            <p className="text-muted">
                                {t('connections.preview.more', { count: preview.total - shown.length })}
                            </p>
                        )}
                    </>
                )}
            </div>

            <div className="flex gap-2">
                <Button onClick={onConfirm} disabled={disabled || !preview?.ready}>
                    {t('connections.preview.confirm')}
                </Button>
                <Button variant="secondary" onClick={onCancel} disabled={disabled}>
                    {t('common.cancel')}
                </Button>
            </div>
        </div>
    );
}
