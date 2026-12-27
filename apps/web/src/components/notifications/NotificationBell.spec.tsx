import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { t } from 'i18next';
import { axe } from 'jest-axe';
import { MemoryRouter, useLocation } from 'react-router';
import type { NotificationDto } from '@ctm/api-client';
import { addDays } from '../../lib/task-timing.js';
import { NotificationBell } from './NotificationBell.js';

const mockApi = {
    listNotifications: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
};

vi.mock('../../auth/AuthContext.js', () => ({
    useAuth: () => ({ api: mockApi }),
}));

const reminder: NotificationDto = {
    id: 'n1',
    type: 'reminder',
    data: { type: 'reminder', taskId: 'task-1' },
    title: 'Reminder',
    body: 'Book the dentist',
    read: false,
    createdAt: new Date().toISOString(),
};

const deadline: NotificationDto = {
    id: 'n3',
    type: 'upcoming_deadline',
    data: { type: 'upcoming_deadline' },
    title: '1 task due this week',
    body: 'Renew passport',
    read: true,
    createdAt: addDays({ date: new Date(), days: -1 }).toISOString(),
};

const lostConnection: NotificationDto = {
    id: 'n2',
    type: 'connector_reconnect',
    data: { type: 'connector_reconnect' },
    title: '1 connector need reconnecting',
    body: 'todoist',
    read: true,
    createdAt: '2026-01-05T09:00:00.000Z',
};

describe('NotificationBell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.listNotifications.mockResolvedValue([reminder, deadline, lostConnection]);
        mockApi.markNotificationRead.mockResolvedValue({ id: 'n1', read: true });
        mockApi.markAllNotificationsRead.mockResolvedValue({ updated: 1 });
    });

    it('opens a named dialog with a section for each day', async () => {
        await openPanel();

        const today = await screen.findByRole('region', { name: t('notifications.panel.groups.today') });
        const earlier = screen.getByRole('region', { name: t('notifications.panel.groups.earlier') });

        const yesterday = screen.getByRole('region', { name: t('notifications.panel.groups.yesterday') });

        expect(within(yesterday).getByRole('button', { name: /Renew passport/ })).toBeInTheDocument();
        expect(within(today).getByRole('button', { name: /Book the dentist/ })).toBeInTheDocument();
        expect(within(earlier).getByRole('button', { name: /todoist/ })).toBeInTheDocument();
        expect(await axe(screen.getByRole('dialog'))).toHaveNoViolations();
    });

    it('says which notifications are unread', async () => {
        await openPanel();

        const unread = new RegExp(t('notifications.panel.unread'));

        expect(await screen.findByRole('button', { name: /Book the dentist/ })).toHaveAccessibleName(unread);
        expect(screen.getByRole('button', { name: /todoist/ })).not.toHaveAccessibleName(unread);
    });

    it('marks a notification read and opens the task it is about', async () => {
        const user = await openPanel();

        await user.click(await screen.findByRole('button', { name: /Book the dentist/ }));

        expect(mockApi.markNotificationRead).toHaveBeenCalledWith({ id: 'n1' });
        expect(screen.getByTestId('location')).toHaveTextContent('/day?taskId=task-1');
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('marks everything read', async () => {
        const user = await openPanel();

        await user.click(await screen.findByRole('button', { name: t('notifications.panel.markAllRead') }));

        expect(mockApi.markAllNotificationsRead).toHaveBeenCalledOnce();
    });

    it('keeps focus where it is when the list refreshes', async () => {
        const user = await openPanel();
        const row = await screen.findByRole('button', { name: /todoist/ });

        row.focus();
        mockApi.listNotifications.mockResolvedValue([{ ...reminder, read: true }, lostConnection]);
        await user.click(screen.getByRole('button', { name: t('notifications.panel.markAllRead') }));
        row.focus();
        await waitFor(() =>
            expect(
                screen.queryByRole('button', { name: t('notifications.panel.markAllRead') }),
            ).not.toBeInTheDocument(),
        );

        expect(row).toHaveFocus();
    });

    it('closes on Escape and returns focus to the bell', async () => {
        const user = await openPanel();

        await user.keyboard('{Escape}');

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(screen.getByRole('button', { name: /Notifications/ })).toHaveFocus();
    });

    it('says so when there is nothing to show', async () => {
        mockApi.listNotifications.mockResolvedValue([]);
        await openPanel();

        expect(await screen.findByText(t('notifications.panel.empty'))).toBeInTheDocument();
    });

    it('reports a failed load rather than an empty list', async () => {
        mockApi.listNotifications.mockRejectedValue(new Error('offline'));
        await openPanel();

        expect(await screen.findByText(t('notifications.panel.loadFailed'))).toBeInTheDocument();
        expect(screen.queryByText(t('notifications.panel.empty'))).not.toBeInTheDocument();
    });
});

async function openPanel(): Promise<ReturnType<typeof userEvent.setup>> {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
        <MemoryRouter>
            <QueryClientProvider client={client}>
                <NotificationBell />
                <Location />
            </QueryClientProvider>
        </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    await screen.findByRole('dialog', { name: t('notifications.panel.title') });

    return user;
}

function Location(): React.JSX.Element {
    const { pathname, search } = useLocation();

    return <span data-testid="location">{`${pathname}${search}`}</span>;
}
