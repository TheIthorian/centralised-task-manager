import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { t } from 'i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { AuthorizedAppDto } from '@ctm/api-client';
import { AuthorizedAppsPage } from './AuthorizedAppsPage.js';

const mockApi = {
    getAuthorizedApps: vi.fn(),
    revokeAuthorizedApp: vi.fn(),
    getAppConfig: vi.fn(async () => ({ mcpUrl: 'https://mcp.example.com' })),
    getBaseUrl: () => 'https://api.example.test',
};

vi.mock('../auth/AuthContext.js', () => ({
    useAuth: () => ({ api: mockApi }),
}));

const appWithMetadata: AuthorizedAppDto = {
    clientId: 'client_abc',
    clientName: 'Metadata App',
    scopes: ['openid'],
    authorizedAt: '2026-07-01T10:00:00.000Z',
    type: 'oauth',
    clientUri: 'https://example.com',
    tosUri: 'https://example.com/tos',
    policyUri: 'https://example.com/privacy',
    contacts: ['ops@example.com'],
    softwareId: 'example-client',
    isVerified: false,
};

function wrapper({ children }: { children: React.ReactNode }): React.JSX.Element {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return (
        <MemoryRouter>
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        </MemoryRouter>
    );
}

describe('AuthorizedAppsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('marks an app this server vouches for as verified', async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([{ ...appWithMetadata, isVerified: true }]);

        render(<AuthorizedAppsPage />, { wrapper });

        expect(await screen.findByText(t('authorizedApps.verified'))).toBeInTheDocument();
        expect(screen.queryByText(t('authorizedApps.unverified'))).not.toBeInTheDocument();
    });

    it('marks an app that registered itself as unverified', async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([appWithMetadata]);

        render(<AuthorizedAppsPage />, { wrapper });

        expect(await screen.findByText(t('authorizedApps.unverified'))).toBeInTheDocument();
    });

    it("drops the caveat about an app's own metadata once it is verified", async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([{ ...appWithMetadata, isVerified: true }]);

        render(<AuthorizedAppsPage />, { wrapper });

        expect(await screen.findByText('https://example.com')).toBeInTheDocument();
        expect(screen.queryByText(t('authorizedApps.declared.unverifiedLabel'))).not.toBeInTheDocument();
    });

    it('shows the metadata an app declared about itself', async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([appWithMetadata]);

        render(<AuthorizedAppsPage />, { wrapper });

        expect(await screen.findByText('https://example.com/tos')).toBeInTheDocument();
        expect(screen.getByText('https://example.com')).toBeInTheDocument();
        expect(screen.getByText('https://example.com/privacy')).toBeInTheDocument();
        expect(screen.getByText('ops@example.com')).toBeInTheDocument();
        expect(screen.getByText('example-client')).toBeInTheDocument();
    });

    it('renders declared metadata as text, never as links or images', async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([appWithMetadata]);

        render(<AuthorizedAppsPage />, { wrapper });

        const app = (await screen.findByText('https://example.com/tos')).closest('li');

        expect(app).toHaveTextContent('Metadata App');
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(app?.querySelector('img')).toBeNull();
    });

    it('renders the logo this server serves, never the URL the app declared', async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([
            { ...appWithMetadata, logoPath: '/oauth/clients/client_abc/logo' } satisfies AuthorizedAppDto,
        ]);

        render(<AuthorizedAppsPage />, { wrapper });

        const logo = await screen.findByRole('img', { name: t('authorizedApps.logoAlt', { name: 'Metadata App' }) });

        expect(logo).toHaveAttribute('src', 'https://api.example.test/oauth/clients/client_abc/logo');
    });

    it('omits the metadata block for an app that declared none', async () => {
        mockApi.getAuthorizedApps.mockResolvedValue([
            {
                clientId: 'client_bare',
                clientName: 'Bare App',
                scopes: ['openid'],
                authorizedAt: '2026-07-01T10:00:00.000Z',
                type: 'oauth',
                isVerified: false,
            } satisfies AuthorizedAppDto,
        ]);

        render(<AuthorizedAppsPage />, { wrapper });

        expect(await screen.findByText('Bare App')).toBeInTheDocument();
        expect(screen.queryByText(t('authorizedApps.declared.unverifiedLabel'))).not.toBeInTheDocument();
    });
});
