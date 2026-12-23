import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { t } from 'i18next';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProfilePage } from './ProfilePage.js';
import { ToastProvider } from '../toast/ToastContext.js';

// Mock AuthContext
const mockLogout = vi.fn();
const mockUpdateUser = vi.fn();
const mockApi = {
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
};

vi.mock('../auth/AuthContext.js', () => ({
    useAuth: () => ({
        user: { id: '1', email: 'test@example.com', name: 'Test User' },
        logout: mockLogout,
        updateUser: mockUpdateUser,
        api: mockApi,
    }),
}));

function wrapper({ children }: { children: React.ReactNode }): React.JSX.Element {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return (
        <QueryClientProvider client={qc}>
            <ToastProvider>{children}</ToastProvider>
        </QueryClientProvider>
    );
}

describe('ProfilePage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders user email in the update form', () => {
        render(<ProfilePage />, { wrapper });
        expect(screen.getByDisplayValue('test@example.com')).toBeInTheDocument();
    });

    it('calls updateMe with new email on save', async () => {
        mockApi.updateMe.mockResolvedValue({ id: '1', email: 'new@example.com' });
        render(<ProfilePage />, { wrapper });

        const emailInput = screen.getByDisplayValue('test@example.com');
        await userEvent.clear(emailInput);
        await userEvent.type(emailInput, 'new@example.com');
        await userEvent.click(screen.getByRole('button', { name: t('common.save') }));

        await waitFor(() => {
            expect(mockApi.updateMe).toHaveBeenCalledWith({
                dto: expect.objectContaining({ email: 'new@example.com' }),
            });
        });
    });

    it('requires typed email confirmation before deleting account', async () => {
        render(<ProfilePage />, { wrapper });

        const deleteBtn = screen.getByRole('button', { name: t('account.delete.action') });
        await userEvent.click(deleteBtn);

        // Confirmation input should appear
        expect(screen.getByLabelText(t('account.delete.typeEmail'))).toBeInTheDocument();
        // delete should NOT have been called yet
        expect(mockApi.deleteMe).not.toHaveBeenCalled();
    });

    it('calls deleteMe and logout after email confirmation', async () => {
        mockApi.deleteMe.mockResolvedValue(undefined);
        render(<ProfilePage />, { wrapper });

        await userEvent.click(screen.getByRole('button', { name: t('account.delete.action') }));

        const confirmInput = screen.getByLabelText(t('account.delete.typeEmail'));
        await userEvent.type(confirmInput, 'test@example.com');
        await userEvent.click(screen.getByRole('button', { name: t('account.delete.confirm') }));

        await waitFor(() => {
            expect(mockApi.deleteMe).toHaveBeenCalled();
            expect(mockLogout).toHaveBeenCalled();
        });
    });
});
