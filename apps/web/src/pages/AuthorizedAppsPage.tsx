import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Skeleton } from '@ctm/ui';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { AuthorizedAppRow } from '../components/settings/AuthorizedAppRow.js';
import { SettingsPage } from '../components/settings/SettingsPage.js';
import { McpConnectorCard } from '../components/sources/McpConnectorCard.js';

/** Settings: connecting an assistant, and the apps that already have access. */
export function AuthorizedAppsPage(): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const apps = useQuery({ queryKey: ['authorized-apps'], queryFn: () => api.getAuthorizedApps() });
    const { data: appConfig } = useQuery({
        queryKey: ['app-config'],
        queryFn: () => api.getAppConfig(),
        staleTime: Infinity,
    });

    return (
        <SettingsPage title={t('apps.title')} description={t('apps.description')}>
            {appConfig && <McpConnectorCard mcpUrl={appConfig.mcpUrl} />}

            <section>
                <h3 className="border-b border-line pb-2 text-sm font-semibold text-fg">{t('apps.withAccess')}</h3>
                {apps.isPending && <Skeleton rows={3} />}
                {apps.isError && (
                    <div className="pt-4">
                        <Banner
                            tone="warn"
                            title={t('apps.loadFailed')}
                            body={getErrorMessage(apps.error, t('errors.tryAgain'))}
                            action={
                                <Button
                                    variant="secondary"
                                    className="mt-1.5 self-start"
                                    onClick={() => void apps.refetch()}
                                >
                                    {t('common.retry')}
                                </Button>
                            }
                        />
                    </div>
                )}
                {apps.data?.length === 0 && <p className="pt-4 text-sm text-muted">{t('apps.none')}</p>}
                {apps.data && apps.data.length > 0 && (
                    <ul>
                        {apps.data.map((app) => (
                            <AuthorizedAppRow key={app.clientId} app={app} />
                        ))}
                    </ul>
                )}
            </section>
        </SettingsPage>
    );
}
