import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, Navigate } from 'react-router';
import type { OAuthClientInfoDto } from '@ctm/api-client';
import { Button, UnverifiedAppNotice } from '@ctm/ui';
import { useAuth } from '../auth/AuthContext.js';
import { FormError } from '../components/FormError.js';
import { CentredPage } from '../components/layout/CentredPage.js';
import config from '../config.js';
import {
    isKnownScope,
    RESOURCE_LABEL_KEYS,
    SCOPE_LABEL_KEYS,
    type ResourceName,
    type ScopeName,
} from '../lib/oauth-scopes.js';

type ScopeEntry = {
    scope: string;
    label: string;
};

type ScopeGroup = {
    resource: string;
    label: string;
    entries: ScopeEntry[];
};

/** OAuth consent page — shown when a client requests access to an account. */
export function OAuthConsentPage(): React.JSX.Element {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    const { user, isLoading, api } = useAuth();

    const rawScope = params.get('scope') ?? 'openid';
    const clientId = params.get('client_id');
    const requestedScopes = rawScope.split(/\s+/).filter(isKnownScope);

    if (!requestedScopes.includes('openid')) requestedScopes.unshift('openid');

    const [selected, setSelected] = useState<Set<string>>(() => new Set(requestedScopes));
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    // A failed lookup is not evidence that the client is trustworthy, but blocking consent on a
    // metadata call would break the flow for a network blip, so the screen renders without the
    // notice rather than retrying or erroring.
    const { data: clientInfo } = useQuery<OAuthClientInfoDto>({
        queryKey: ['oauth-client-info', clientId],
        queryFn: () => api.getOAuthClientInfo({ clientId: clientId ?? '' }),
        enabled: Boolean(clientId),
        retry: false,
    });

    const scopeGroups = buildScopeGroups({
        requestedScopes,
        scopeLabel: (scope) => t(SCOPE_LABEL_KEYS[scope]),
        resourceLabel: (resource) => t(RESOURCE_LABEL_KEYS[resource]),
    });

    if (isLoading) return <></>;

    if (!user) {
        const returnTo = `/oauth/consent?${params.toString()}`;
        return <Navigate to={`/login?return=${encodeURIComponent(returnTo)}`} replace />;
    }

    const appName = clientInfo?.clientName || clientId;

    const toggleScope = (scope: string): void => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(scope)) {
                next.delete(scope);
            } else {
                next.add(scope);
            }
            return next;
        });
    };

    const handleSubmit = async (e: React.FormEvent): Promise<void> => {
        e.preventDefault();
        setError('');
        setLoading(true);

        const postParams = new URLSearchParams({
            response_type: params.get('response_type') ?? 'code',
            redirect_uri: params.get('redirect_uri') ?? '',
            code_challenge: params.get('code_challenge') ?? '',
            scope: rawScope,
            state: params.get('state') ?? '',
        });

        if (clientId) {
            postParams.set('client_id', clientId);
        }

        const selectedWithOpenid = new Set(selected);
        selectedWithOpenid.add('openid');

        const accessToken = api.getAccessToken();

        const apiBase = config.apiUrl;

        try {
            const res = await fetch(`${apiBase}/oauth/authorize?${postParams.toString()}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
                },
                body: JSON.stringify({ selected_scopes: [...selectedWithOpenid].join(' ') }),
            });

            if (res.ok) {
                const data = (await res.json()) as { location: string };

                window.location.assign(data.location);

                return;
            } else if (res.status === 401) {
                setError(t('oauth.consent.sessionExpired'));
            } else {
                setError(t('oauth.consent.failed'));
            }
        } catch {
            setError(t('oauth.consent.failed'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <CentredPage
            eyebrow={
                appName
                    ? t('oauth.consent.requestingAccess', { app: appName })
                    : t('oauth.consent.requestingAccessUnnamed')
            }
            title={t('oauth.consent.title')}
            description={t('oauth.consent.signedInAs', { email: user.email })}
        >
            {clientInfo && !clientInfo.isVerified && (
                <UnverifiedAppNotice
                    title={t('oauth.consent.unverified.title')}
                    body={t('oauth.consent.unverified.body')}
                    hostsLabel={t('oauth.consent.unverified.hostsLabel')}
                    hosts={clientInfo.redirectHosts}
                />
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-4">
                    <h2 className="text-sm font-semibold text-fg">{t('oauth.consent.permissions')}</h2>
                    <p className="text-sm text-fg">
                        {t('oauth.consent.scopes.openid')}{' '}
                        <span className="text-muted">{t('oauth.consent.required')}</span>
                    </p>
                    {scopeGroups.map((group) => (
                        <fieldset key={group.resource} className="border-t border-hair pt-3">
                            <legend className="float-left w-full pb-1 text-[13px] text-muted">{group.label}</legend>
                            {group.entries.map((entry) => (
                                <label
                                    key={entry.scope}
                                    className="clear-both flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-fg md:min-h-8"
                                >
                                    <input
                                        type="checkbox"
                                        checked={selected.has(entry.scope)}
                                        onChange={() => toggleScope(entry.scope)}
                                        className="h-4 w-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                    />
                                    {entry.label}
                                </label>
                            ))}
                        </fieldset>
                    ))}
                </div>
                <FormError message={error || null} />
                <Button type="submit" disabled={loading}>
                    {loading ? t('oauth.consent.submitting') : t('oauth.consent.submit')}
                </Button>
                <p className="text-[13px] text-muted">{t('oauth.consent.redirectNote')}</p>
            </form>
        </CentredPage>
    );
}

/** Groups the requested scopes by the resource they act on. `openid` is rendered separately. */
function buildScopeGroups({
    requestedScopes,
    scopeLabel,
    resourceLabel,
}: {
    requestedScopes: ScopeName[];
    scopeLabel: (scope: ScopeName) => string;
    resourceLabel: (resource: ResourceName) => string;
}): ScopeGroup[] {
    const groups = new Map<ResourceName, ScopeGroup>();

    for (const scope of requestedScopes) {
        const resource = resourceOf(scope);

        if (!resource) continue;

        let group = groups.get(resource);

        if (!group) {
            group = { resource, label: resourceLabel(resource), entries: [] };
            groups.set(resource, group);
        }

        group.entries.push({ scope, label: scopeLabel(scope) });
    }

    return [...groups.values()];
}

/** The resource a scope acts on, or null for a scope that names no resource (`openid`). */
function resourceOf(scope: ScopeName): ResourceName | null {
    const resource = scope.slice(0, scope.indexOf(':'));

    return resource in RESOURCE_LABEL_KEYS ? (resource as ResourceName) : null;
}
