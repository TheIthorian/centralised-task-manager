import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AuthorizedAppDto } from '@ctm/api-client';
import { Button } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { isKnownScope, SCOPE_LABEL_KEYS } from '../../lib/oauth-scopes.js';
import { FormError } from '../FormError.js';

/** One app that can reach the account: what it may do, what it says about itself, and a way to end it. */
export function AuthorizedAppRow({ app }: { app: AuthorizedAppDto }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { api } = useAuth();
    const queryClient = useQueryClient();
    const [confirming, setConfirming] = useState(false);
    const revoke = useMutation({
        mutationFn: () => api.revokeAuthorizedApp({ clientId: app.clientId }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['authorized-apps'] }),
    });

    const access = app.scopes
        .filter((scope) => scope !== 'openid')
        .map((scope) => (isKnownScope(scope) ? t(SCOPE_LABEL_KEYS[scope]) : scope));
    const declared = [
        { label: t('authorizedApps.declared.website'), value: app.clientUri },
        { label: t('authorizedApps.declared.terms'), value: app.tosUri },
        { label: t('authorizedApps.declared.privacy'), value: app.policyUri },
        { label: t('authorizedApps.declared.contact'), value: app.contacts?.join(', ') },
        { label: t('authorizedApps.declared.softwareId'), value: app.softwareId },
    ].filter((entry) => entry.value);

    return (
        <li className="flex flex-col gap-3 border-b border-hair py-4">
            <div className="flex items-start gap-3">
                {/* A path on the API origin, not the URL the app declared: the server fetched and re-encoded it. */}
                {app.logoPath && (
                    <img
                        src={`${api.getBaseUrl()}${app.logoPath}`}
                        alt={t('authorizedApps.logoAlt', { name: app.clientName })}
                        width={32}
                        height={32}
                        className="h-8 w-8 shrink-0 rounded-ctm border border-line"
                    />
                )}
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="break-words font-medium text-fg">{app.clientName}</span>
                        <span className={app.isVerified ? 'text-muted' : 'text-warn'}>
                            {app.isVerified ? t('authorizedApps.verified') : t('authorizedApps.unverified')}
                        </span>
                    </p>
                    {access.length > 0 && (
                        <p className="text-[13px] text-muted">
                            {new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(access)}
                        </p>
                    )}
                    <p className="text-[13px] text-muted">
                        {t('authorizedApps.since', {
                            date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
                                new Date(app.authorizedAt),
                            ),
                        })}
                    </p>
                    {!app.isVerified && (
                        <p className="pt-1 text-[13px] text-fg">{t('authorizedApps.unverifiedHint')}</p>
                    )}
                </div>
                {!confirming && (
                    <Button
                        variant="danger"
                        onClick={() => setConfirming(true)}
                        aria-label={t('authorizedApps.revokeApp', { name: app.clientName })}
                    >
                        {t('authorizedApps.revoke')}
                    </Button>
                )}
            </div>

            {declared.length > 0 && (
                <div className="text-[13px]">
                    {!app.isVerified && (
                        <p className="pb-1 text-muted">{t('authorizedApps.declared.unverifiedLabel')}</p>
                    )}
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                        {declared.map((entry) => (
                            <div key={entry.label} className="contents">
                                <dt className="text-muted">{entry.label}</dt>
                                {/* Plain text, never a link: these values are supplied by the app itself. */}
                                <dd className="break-all text-fg">{entry.value}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            )}

            {confirming && (
                <div className="flex flex-col items-start gap-3">
                    <p role="status" className="text-sm text-fg">
                        {t('authorizedApps.confirmBody', { name: app.clientName })}
                    </p>
                    <FormError
                        message={revoke.isError ? getErrorMessage(revoke.error, t('errors.tryAgain')) : null}
                    />
                    <div className="flex gap-2">
                        <Button variant="danger" onClick={() => revoke.mutate()} disabled={revoke.isPending}>
                            {revoke.isPending ? t('authorizedApps.revoking') : t('authorizedApps.confirm')}
                        </Button>
                        <Button variant="secondary" onClick={() => setConfirming(false)}>
                            {t('common.cancel')}
                        </Button>
                    </div>
                </div>
            )}
        </li>
    );
}
