import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { t } from 'i18next';
import { MemoryRouter } from 'react-router';

// Mock useRouteError to control what error is returned
vi.mock('react-router', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react-router')>();
    return {
        ...actual,
        useRouteError: vi.fn(),
    };
});

import { useRouteError } from 'react-router';
import { ErrorPage } from './ErrorPage.js';

describe('ErrorPage', () => {
    afterEach(() => {
        vi.resetAllMocks();
    });

    it('renders error heading', () => {
        vi.mocked(useRouteError).mockReturnValue(new Error('Route crashed'));
        render(
            <MemoryRouter>
                <ErrorPage />
            </MemoryRouter>,
        );
        expect(screen.getByRole('heading', { name: t('errors.generic') })).toBeInTheDocument();
    });

    it('renders reload button', () => {
        vi.mocked(useRouteError).mockReturnValue(new Error('Route crashed'));
        render(
            <MemoryRouter>
                <ErrorPage />
            </MemoryRouter>,
        );
        expect(screen.getByRole('button', { name: t('crash.reload') })).toBeInTheDocument();
    });

    it('renders go home link', () => {
        vi.mocked(useRouteError).mockReturnValue(new Error('Route crashed'));
        render(
            <MemoryRouter>
                <ErrorPage />
            </MemoryRouter>,
        );
        expect(screen.getByRole('link', { name: t('nav.backToTasks') })).toBeInTheDocument();
    });

    it('handles non-Error thrown values', () => {
        vi.mocked(useRouteError).mockReturnValue('a plain string error');
        render(
            <MemoryRouter>
                <ErrorPage />
            </MemoryRouter>,
        );
        expect(screen.getByRole('heading', { name: t('errors.generic') })).toBeInTheDocument();
        expect(screen.getByText('a plain string error')).toBeInTheDocument();
    });
});
