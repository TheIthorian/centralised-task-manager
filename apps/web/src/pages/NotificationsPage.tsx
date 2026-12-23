import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ChannelPrefsDto, NotificationPreferencesDto, UpdateNotificationPreferencesDto } from '@ctm/api-client';
import { Banner, Button, Checkbox, Skeleton } from '@ctm/ui';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { SettingsPage } from '../components/settings/SettingsPage.js';

type NotificationKey = keyof NotificationPreferencesDto;

const TYPES = ['reminder', 'upcomingDeadline', 'dailySummary', 'connectorReconnect'] as const satisfies NotificationKey[];

// The API also stores an email preference, but nothing delivers email yet.
const CHANNELS = ['inApp', 'discord'] as const satisfies (keyof ChannelPrefsDto)[];

/** Settings: which messages are sent, and where. */
export function NotificationsPage(): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const queryClient = useQueryClient();
    const preferences = useQuery({
        queryKey: ['notification-preferences'],
        queryFn: () => api.getNotificationPreferences(),
    });
    const { data: connectors } = useQuery({ queryKey: ['connectors'], queryFn: () => api.listConnectors() });
    const discordConnected = connectors?.some(({ source, accounts }) => source === 'discord' && accounts.length > 0);

    const save = useMutation({
        mutationFn: (dto: UpdateNotificationPreferencesDto) => api.updateNotificationPreferences({ dto }),
        onSuccess: (saved) => queryClient.setQueryData(['notification-preferences'], saved),
    });

    return (
        <SettingsPage title={t('notifications.title')} description={t('notifications.description')}>
            {preferences.isPending && <Skeleton rows={4} />}

            {preferences.isError && (
                <Banner
                    tone="warn"
                    title={t('notifications.loadFailed')}
                    body={getErrorMessage(preferences.error, t('errors.tryAgain'))}
                    action={
                        <Button
                            variant="secondary"
                            className="mt-1.5 self-start"
                            onClick={() => void preferences.refetch()}
                        >
                            {t('common.retry')}
                        </Button>
                    }
                />
            )}

            {save.isError && (
                <Banner
                    tone="warn"
                    title={t('errors.notSaved')}
                    body={getErrorMessage(save.error, t('errors.tryAgain'))}
                />
            )}

            {preferences.isSuccess && (
                <table className="w-full border-collapse">
                    <thead>
                        <tr className="border-b border-line text-[13px] text-muted">
                            <th scope="col" className="pb-2 text-left font-medium">
                                {t('notifications.typeHeading')}
                            </th>
                            {CHANNELS.map((channel) => (
                                <th key={channel} scope="col" className="w-20 pb-2 text-center font-medium md:w-28">
                                    {t(`notifications.channels.${channel}`)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {TYPES.map((type) => (
                            <tr key={type} className="border-b border-hair">
                                <th scope="row" className="py-3.5 pr-4 text-left font-normal">
                                    <span className="block text-sm font-medium text-fg">
                                        {t(`notifications.types.${type}.title`)}
                                    </span>
                                    <span className="block text-[13px] text-muted">
                                        {t(`notifications.types.${type}.body`)}
                                    </span>
                                </th>
                                {CHANNELS.map((channel) => {
                                    const unavailable = channel === 'discord' && !discordConnected;

                                    return (
                                        <td key={channel} className="text-center">
                                            <span className="inline-flex">
                                                <Checkbox
                                                    checked={!unavailable && preferences.data[type][channel]}
                                                    onChange={(value) =>
                                                        save.mutate({ [type]: { [channel]: value } })
                                                    }
                                                    label={t('notifications.toggle', {
                                                        type: t(`notifications.types.${type}.title`),
                                                        channel: t(`notifications.channels.${channel}`),
                                                    })}
                                                    disabled={unavailable || save.isPending}
                                                />
                                            </span>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            {connectors && !discordConnected && (
                <p className="text-sm text-muted">
                    {t('notifications.discordHint')}{' '}
                    <Link
                        to="/settings/connectors"
                        className="font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        {t('notifications.connectDiscord')}
                    </Link>
                </p>
            )}
        </SettingsPage>
    );
}
