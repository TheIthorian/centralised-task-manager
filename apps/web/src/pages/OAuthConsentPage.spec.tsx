import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { t } from 'i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { OAuthClientInfoDto } from '@ctm/api-client';
import { OAuthConsentPage } from './OAuthConsentPage.js';

const mockUser = { id: '1', email: 'user@example.com', name: 'Test User' };
const mockApi = {
    getAccessToken: vi.fn(() => 'mock-token'),
    getOAuthClientInfo: vi.fn<() => Promise<OAuthClientInfoDto>>(),
};

vi.mock('../auth/AuthContext.js', () => ({
    useAuth: vi.fn(() => ({ user: mockUser, isLoading: false, api: mockApi })),
}));

function renderConsentPage(search: string): ReturnType<typeof render> {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={[`/oauth/consent${search}`]}>
                <Routes>
                    <Route path="/oauth/consent" element={<OAuthConsentPage />} />
                    <Route path="/login" element={<div>Login page</div>} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

const knownClient: OAuthClientInfoDto = {
    clientId: 'client_abc',
    clientName: 'Claude',
    isVerified: true,
    redirectHosts: ['claude.ai'],
};

const consentSearch =
    '?client_id=client_abc&scope=tasks:read&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code&state=xyz';

const allowButton = (): HTMLElement => screen.getByRole('button', { name: t('oauth.consent.submit') });

const denyButton = (): HTMLElement => screen.getByRole('button', { name: t('oauth.consent.deny') });

describe('OAuthConsentPage', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        mockApi.getAccessToken.mockReturnValue('mock-token');
        mockApi.getOAuthClientInfo.mockReset();
    });

    it('renders the requesting access header', () => {
        renderConsentPage(
            '?scope=tasks:read+tasks:write&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
        );
        expect(screen.getByText(t('oauth.consent.requestingAccessUnnamed'))).toBeInTheDocument();
    });

    it('shows the signed-in user email', () => {
        renderConsentPage(
            '?scope=tasks:read&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
        );
        expect(screen.getByText(/user@example.com/i)).toBeInTheDocument();
    });

    it('renders scope groups from the scope query param', () => {
        renderConsentPage(
            '?scope=tasks:read+tasks:write+notifications:read&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
        );
        expect(screen.getByRole('group', { name: t('oauth.consent.resources.tasks') })).toBeInTheDocument();
        expect(screen.getByRole('group', { name: t('oauth.consent.resources.notifications') })).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: t('oauth.consent.scopes.tasks_read') })).toBeInTheDocument();
    });

    it('renders openid as locked/required', () => {
        renderConsentPage(
            '?scope=openid+tasks:read&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
        );
        expect(screen.getByText(t('oauth.consent.required'))).toBeInTheDocument();
    });

    it('allows toggling a scope off', () => {
        renderConsentPage(
            '?scope=tasks:read+tasks:write&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
        );
        const writeCheckbox = screen.getByRole('checkbox', { name: t('oauth.consent.scopes.tasks_write') });
        expect(writeCheckbox).toBeChecked();
        fireEvent.click(writeCheckbox);
        expect(writeCheckbox).not.toBeChecked();
    });

    it('does not render email or password fields', () => {
        renderConsentPage(
            '?scope=tasks:read&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
        );
        expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
        expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    });

    it('shows session expired error on 401', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401, ok: false }));
        mockApi.getOAuthClientInfo.mockResolvedValue(knownClient);
        renderConsentPage(consentSearch);
        await waitFor(() => expect(allowButton()).toBeEnabled());
        fireEvent.click(allowButton());
        await waitFor(() => expect(screen.getByText(t('oauth.consent.sessionExpired'))).toBeInTheDocument());
    });

    it('redirects browser on successful authorisation', async () => {
        const mockFetch = vi.fn().mockResolvedValue({
            status: 200,
            ok: true,
            json: () => Promise.resolve({ location: 'http://localhost:4000/cb?code=abc123' }),
        });
        vi.stubGlobal('fetch', mockFetch);
        const assignSpy = vi.fn();
        Object.defineProperty(window, 'location', { value: { assign: assignSpy }, writable: true });

        mockApi.getOAuthClientInfo.mockResolvedValue(knownClient);
        renderConsentPage(consentSearch);
        await waitFor(() => expect(allowButton()).toBeEnabled());
        fireEvent.click(allowButton());

        await waitFor(() => expect(assignSpy).toHaveBeenCalledWith('http://localhost:4000/cb?code=abc123'));
    });

    describe('client verification', () => {
        it('warns that a dynamically registered client is unverified', async () => {
            mockApi.getOAuthClientInfo.mockResolvedValue({
                clientId: 'client_abc',
                clientName: 'Google Tasks (Official)',
                isVerified: false,
                redirectHosts: ['tasks-officiaI.example.com'],
            });

            renderConsentPage(consentSearch);

            expect(await screen.findByText(t('oauth.consent.unverified.title'))).toBeInTheDocument();
            expect(screen.getByText('tasks-officiaI.example.com')).toBeInTheDocument();
            expect(allowButton()).toBeEnabled();
        });

        it('names the requesting client from its registered name', async () => {
            mockApi.getOAuthClientInfo.mockResolvedValue({
                clientId: 'client_abc',
                clientName: 'Claude',
                isVerified: false,
                redirectHosts: ['claude.ai'],
            });

            renderConsentPage(consentSearch);

            expect(await screen.findByText(t('oauth.consent.requestingAccess', { app: 'Claude' }))).toBeInTheDocument();
        });

        it('shows no warning for a client this server vouches for', async () => {
            mockApi.getOAuthClientInfo.mockResolvedValue({
                clientId: 'client_abc',
                clientName: 'CTM MCP Server',
                isVerified: true,
                redirectHosts: ['mcp.example.com'],
            });

            renderConsentPage(consentSearch);

            await screen.findByText(t('oauth.consent.requestingAccess', { app: 'CTM MCP Server' }));
            expect(screen.queryByText(t('oauth.consent.unverified.title'))).not.toBeInTheDocument();
            expect(allowButton()).toBeEnabled();
        });

        it('blocks approval while the client is being looked up', () => {
            const fetchSpy = vi.fn();
            vi.stubGlobal('fetch', fetchSpy);
            mockApi.getOAuthClientInfo.mockReturnValue(new Promise(() => {}));

            renderConsentPage(consentSearch);

            expect(screen.getByText(t('oauth.consent.checkingApp'))).toBeInTheDocument();
            expect(allowButton()).toBeDisabled();
            expect(screen.queryByText(/client_abc/)).not.toBeInTheDocument();

            fireEvent.submit(allowButton().closest('form')!);
            expect(fetchSpy).not.toHaveBeenCalled();
        });

        it('blocks approval when the lookup fails, until a retry succeeds', async () => {
            mockApi.getOAuthClientInfo.mockRejectedValueOnce(new Error('network down'));
            mockApi.getOAuthClientInfo.mockResolvedValueOnce({ ...knownClient, isVerified: false });

            renderConsentPage(consentSearch);

            expect(await screen.findByText(t('oauth.consent.appLookupFailed.title'))).toBeInTheDocument();
            expect(allowButton()).toBeDisabled();
            expect(screen.queryByText(/client_abc/)).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));

            expect(await screen.findByText(t('oauth.consent.unverified.title'))).toBeInTheDocument();
            expect(allowButton()).toBeEnabled();
            expect(screen.queryByText(t('oauth.consent.appLookupFailed.title'))).not.toBeInTheDocument();
        });

        it('blocks approval when the lookup returns nothing', async () => {
            mockApi.getOAuthClientInfo.mockResolvedValue(null as unknown as OAuthClientInfoDto);

            renderConsentPage(consentSearch);

            expect(await screen.findByText(t('oauth.consent.appLookupFailed.title'))).toBeInTheDocument();
            expect(allowButton()).toBeDisabled();
        });

        it('offers no decision when the request carries no client_id', () => {
            renderConsentPage(
                '?scope=tasks:read&redirect_uri=http://localhost:4000/cb&code_challenge=abc&response_type=code',
            );

            expect(mockApi.getOAuthClientInfo).not.toHaveBeenCalled();
            expect(screen.getByText(t('oauth.consent.missingApp.title'))).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: t('common.retry') })).not.toBeInTheDocument();
            expect(allowButton()).toBeDisabled();
            expect(denyButton()).toBeDisabled();
        });
    });

    describe('denying', () => {
        const assignSpy = vi.fn();

        beforeEach(() => {
            assignSpy.mockReset();
            Object.defineProperty(window, 'location', { value: { assign: assignSpy }, writable: true });
            mockApi.getOAuthClientInfo.mockResolvedValue(knownClient);
        });

        it('asks the server to refuse and follows the location it returns', async () => {
            const location = 'http://localhost:4000/cb?error=access_denied&state=xyz';
            const fetchSpy = vi.fn().mockResolvedValue({
                status: 200,
                ok: true,
                json: () => Promise.resolve({ location }),
            });
            vi.stubGlobal('fetch', fetchSpy);

            renderConsentPage(consentSearch);
            fireEvent.click(denyButton());

            await waitFor(() => expect(assignSpy).toHaveBeenCalledWith(location));
            expect(fetchSpy).toHaveBeenCalledTimes(1);
            const url = new URL(fetchSpy.mock.calls[0]![0] as string, 'http://api.test');
            expect(url.pathname).toMatch(/\/oauth\/authorize\/deny$/);
            expect(url.searchParams.get('client_id')).toBe('client_abc');
            expect(url.searchParams.get('state')).toBe('xyz');
        });

        it('stays on the page when the server rejects the redirect URI', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 400, ok: false }));

            renderConsentPage(consentSearch);
            fireEvent.click(denyButton());

            expect(await screen.findByText(t('oauth.consent.failed'))).toBeInTheDocument();
            expect(assignSpy).not.toHaveBeenCalled();
        });

        it('stays available when the client lookup fails', async () => {
            mockApi.getOAuthClientInfo.mockRejectedValue(new Error('network down'));

            renderConsentPage(consentSearch);

            await screen.findByText(t('oauth.consent.appLookupFailed.title'));
            expect(denyButton()).toBeEnabled();
        });
    });
});
