import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { t } from 'i18next';
import { axe } from 'jest-axe';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { NotificationsPage } from './NotificationsPage.js';

const mockPrefs = {
    connectorReconnect: { inApp: true, discord: false, email: false },
    dailySummary: { inApp: true, discord: false, email: false },
    reminder: { inApp: false, discord: false, email: false },
    upcomingDeadline: { inApp: true, discord: false, email: false },
};

const mockApi = {
    getNotificationPreferences: vi.fn(),
    listConnectors: vi.fn(),
    updateNotificationPreferences: vi.fn(),
};

vi.mock('../auth/AuthContext.js', () => ({
    useAuth: () => ({ api: mockApi }),
}));

function wrapper({ children }: { children: React.ReactNode }): React.JSX.Element {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return (
        <MemoryRouter>
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        </MemoryRouter>
    );
}

describe('NotificationsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.getNotificationPreferences.mockResolvedValue(mockPrefs);
        mockApi.listConnectors.mockResolvedValue([{ source: 'discord', accounts: [] }]);
    });

    const reminderInApp = (): Promise<HTMLElement> =>
        screen.findByRole('checkbox', {
            name: t('notifications.toggle', {
                type: t('notifications.types.reminder.title'),
                channel: t('notifications.channels.inApp'),
            }),
        });

    it('offers every notification type on the channels that deliver', async () => {
        const { container } = render(<NotificationsPage />, { wrapper });

        await reminderInApp();
        expect(screen.getAllByRole('checkbox')).toHaveLength(8);
        expect(screen.getAllByRole('columnheader')).toHaveLength(3);
        expect(await axe(container)).toHaveNoViolations();
    });

    it('holds Discord back and links to connecting it until it is connected', async () => {
        render(<NotificationsPage />, { wrapper });

        expect(await screen.findByRole('link', { name: t('notifications.connectDiscord') })).toHaveAttribute(
            'href',
            '/settings/connectors',
        );
        expect((await screen.findAllByRole('checkbox')).filter((box) => box.hasAttribute('disabled'))).toHaveLength(4);
    });

    it('saves a change to one channel of one type', async () => {
        mockApi.updateNotificationPreferences.mockResolvedValue({
            ...mockPrefs,
            reminder: { inApp: true, discord: false, email: false },
        });
        render(<NotificationsPage />, { wrapper });

        await userEvent.click(await reminderInApp());

        expect(mockApi.updateNotificationPreferences).toHaveBeenCalledWith({ dto: { reminder: { inApp: true } } });
        await waitFor(async () => expect(await reminderInApp()).toBeChecked());
    });

    it('says when preferences could not be loaded', async () => {
        mockApi.getNotificationPreferences.mockRejectedValue(new Error('Network error'));
        render(<NotificationsPage />, { wrapper });

        expect(await screen.findByText(t('notifications.loadFailed'))).toBeInTheDocument();
    });

    it('says the write did not land, and leaves the control showing the saved state', async () => {
        mockApi.updateNotificationPreferences.mockRejectedValue(new Error('Save failed'));
        render(<NotificationsPage />, { wrapper });

        await userEvent.click(await reminderInApp());

        expect(await screen.findByText(t('errors.notSaved'))).toBeInTheDocument();
        expect(await reminderInApp()).not.toBeChecked();
    });
});
