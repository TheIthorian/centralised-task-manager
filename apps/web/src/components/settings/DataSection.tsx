import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ImportResponseDto } from '@ctm/api-client';
import { Button } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { FormError } from '../FormError.js';

type OnConflict = 'replace' | 'ignore';

const CONFLICT_CHOICES: OnConflict[] = ['ignore', 'replace'];

/** Take a copy of everything out as JSON, or bring tasks back in from one. */
export function DataSection(): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const queryClient = useQueryClient();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [files, setFiles] = useState<File[]>([]);
    const [onConflict, setOnConflict] = useState<OnConflict>('ignore');

    const exportData = useMutation({
        mutationFn: async (): Promise<number> => {
            const { exportId, files: parts } = await api.exportData();

            for (const part of parts) {
                const blob = await api.downloadExportFile({ exportId, filename: part.filename });

                triggerDownload({ blob, filename: part.filename });
            }

            return parts.length;
        },
    });

    const importData = useMutation({
        mutationFn: (): Promise<ImportResponseDto> => api.importData({ files, onConflict }),
        onSuccess: async () => {
            setFiles([]);

            if (fileInputRef.current) fileInputRef.current.value = '';

            await queryClient.invalidateQueries({ queryKey: ['tasks'] });
        },
    });

    return (
        <>
            <section className="flex flex-col items-start gap-3 border-t border-hair pt-6">
                <h3 className="text-sm font-semibold text-fg">{t('data.export.title')}</h3>
                <p className="max-w-[60ch] text-sm text-muted">{t('data.export.body')}</p>
                <Button variant="secondary" onClick={() => exportData.mutate()} disabled={exportData.isPending}>
                    {exportData.isPending ? t('data.export.pending') : t('data.export.action')}
                </Button>
                <p aria-live="polite" className="text-sm text-fg empty:hidden">
                    {exportData.isSuccess && t('data.export.done', { count: exportData.data })}
                </p>
                <FormError
                    message={exportData.isError ? getErrorMessage(exportData.error, t('errors.tryAgain')) : null}
                />
            </section>

            <section className="flex flex-col items-start gap-3 border-t border-hair pt-6">
                <h3 className="text-sm font-semibold text-fg">{t('data.import.title')}</h3>
                <p className="max-w-[60ch] text-sm text-muted">{t('data.import.body')}</p>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    multiple
                    aria-label={t('data.import.files')}
                    onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                    className="block min-h-11 w-full max-w-[400px] rounded-ctm text-sm text-fg file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-ctm file:border file:border-solid file:border-line file:bg-panel file:px-3.5 file:text-sm file:font-medium file:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:min-h-0"
                />
                <fieldset>
                    <legend className="pb-1 text-[13px] font-medium text-fg">{t('data.import.conflict')}</legend>
                    {CONFLICT_CHOICES.map((choice) => (
                        <label
                            key={choice}
                            className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-fg md:min-h-8"
                        >
                            <input
                                type="radio"
                                name="onConflict"
                                value={choice}
                                checked={onConflict === choice}
                                onChange={() => setOnConflict(choice)}
                                className="h-4 w-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            />
                            {t(`data.import.${choice}`)}
                        </label>
                    ))}
                </fieldset>
                <Button
                    variant="secondary"
                    onClick={() => importData.mutate()}
                    disabled={files.length === 0 || importData.isPending}
                >
                    {importData.isPending ? t('data.import.pending') : t('data.import.action')}
                </Button>
                <p aria-live="polite" className="text-sm text-fg empty:hidden">
                    {importData.isSuccess && (
                        <>
                            {t('data.import.done', { count: importData.data.imported.tasks })}{' '}
                            {t('data.import.skipped', { count: importData.data.skipped.tasks })}
                        </>
                    )}
                </p>
                <FormError
                    message={importData.isError ? getErrorMessage(importData.error, t('errors.tryAgain')) : null}
                />
            </section>
        </>
    );
}

/** Trigger a browser download for an in-memory Blob. */
function triggerDownload({ blob, filename }: { blob: Blob; filename: string }): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
}
