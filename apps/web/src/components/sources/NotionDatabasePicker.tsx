import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Banner, Button, Skeleton } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';

type NotionDatabasePickerProps = { connectionId: string; onSaved: () => void };

/** The last step of connecting Notion: which database holds the tasks. */
export function NotionDatabasePicker({ connectionId, onSaved }: NotionDatabasePickerProps): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const [selectedId, setSelectedId] = useState('');
    const databases = useQuery({
        queryKey: ['notion-databases', connectionId],
        queryFn: () => api.listNotionDatabases({ connectionId }),
    });
    const save = useMutation({
        mutationFn: () => api.setConnectionDetails({ connectionId, details: { databaseId: selectedId } }),
        onSuccess: onSaved,
    });

    if (databases.isPending) return <Skeleton rows={3} />;

    if (databases.isError) {
        return (
            <Banner
                tone="warn"
                title={t('connections.notion.loadFailed')}
                body={getErrorMessage(databases.error, t('errors.tryAgain'))}
                action={
                    <Button variant="secondary" className="self-start" onClick={() => void databases.refetch()}>
                        {t('common.retry')}
                    </Button>
                }
            />
        );
    }

    if (databases.data.length === 0) {
        return (
            <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-fg">{t('connections.notion.empty')}</p>
                <Button variant="secondary" onClick={() => void databases.refetch()}>
                    {t('connections.notion.checkAgain')}
                </Button>
            </div>
        );
    }

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate();
            }}
            className="flex flex-col items-start gap-4"
        >
            <fieldset className="flex w-full flex-col gap-2" disabled={save.isPending}>
                <legend className="pb-2 text-sm font-semibold text-fg">{t('connections.notion.question')}</legend>
                {databases.data.map((database) => (
                    <label
                        key={database.id}
                        className={clsx(
                            'flex min-h-11 cursor-pointer items-center gap-3 rounded-ctm border px-3 text-sm font-medium text-fg',
                            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
                            selectedId === database.id ? 'border-accent bg-selected' : 'border-line hover:border-muted',
                        )}
                    >
                        <input
                            type="radio"
                            name="database"
                            value={database.id}
                            checked={selectedId === database.id}
                            onChange={() => setSelectedId(database.id)}
                            className="h-4 w-4 accent-primary"
                        />
                        {database.name}
                    </label>
                ))}
            </fieldset>
            {save.isError && (
                <Banner
                    tone="warn"
                    title={t('errors.notSaved')}
                    body={getErrorMessage(save.error, t('errors.tryAgain'))}
                />
            )}
            <Button type="submit" disabled={!selectedId || save.isPending}>
                {save.isPending ? t('common.saving') : t('connections.notion.use')}
            </Button>
        </form>
    );
}
