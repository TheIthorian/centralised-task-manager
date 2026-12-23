import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { t } from 'i18next';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DataSection } from './DataSection.js';

const mockApi = {
    exportData: vi.fn(),
    downloadExportFile: vi.fn(),
    importData: vi.fn(),
};

vi.mock('../../auth/AuthContext.js', () => ({
    useAuth: () => ({ api: mockApi }),
}));

function wrapper({ children }: { children: React.ReactNode }): React.JSX.Element {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('DataSection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        URL.createObjectURL = vi.fn(() => 'blob:mock');
        URL.revokeObjectURL = vi.fn();
    });

    it('exports data and downloads each file', async () => {
        mockApi.exportData.mockResolvedValue({
            exportId: 'uuid-1',
            files: [
                { filename: 'export-part-1.json', sizeBytes: 1, contentType: 'application/json', sha256: 'a' },
                { filename: 'export-part-2.json', sizeBytes: 1, contentType: 'application/json', sha256: 'b' },
            ],
        });
        mockApi.downloadExportFile.mockResolvedValue(new Blob(['{}']));

        render(<DataSection />, { wrapper });

        await userEvent.click(screen.getByRole('button', { name: t('data.export.action') }));

        await waitFor(() => {
            expect(mockApi.exportData).toHaveBeenCalled();
            expect(mockApi.downloadExportFile).toHaveBeenCalledTimes(2);
        });
        expect(screen.getByText(t('data.export.done', { count: 2 }))).toBeInTheDocument();
    });

    it('import button is disabled until files are selected', () => {
        render(<DataSection />, { wrapper });
        expect(screen.getByRole('button', { name: t('data.import.action') })).toBeDisabled();
    });

    it('imports selected files with chosen conflict strategy and shows summary', async () => {
        mockApi.importData.mockResolvedValue({
            imported: { tasks: 3 },
            skipped: { tasks: 2 },
        });

        render(<DataSection />, { wrapper });

        const file = new File(['{}'], 'export-part-1.json', { type: 'application/json' });
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        await userEvent.upload(input, file);

        await userEvent.click(screen.getByLabelText(t('data.import.replace')));
        await userEvent.click(screen.getByRole('button', { name: t('data.import.action') }));

        await waitFor(() => {
            expect(mockApi.importData).toHaveBeenCalledWith({
                files: [file],
                onConflict: 'replace',
            });
        });
        expect(
            screen.getByText(`${t('data.import.done', { count: 3 })} ${t('data.import.skipped', { count: 2 })}`),
        ).toBeInTheDocument();
    });
});
