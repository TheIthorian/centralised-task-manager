import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { t } from 'i18next';
import { axe } from 'jest-axe';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NotFoundPage } from './NotFoundPage.js';

function renderPage(): HTMLElement {
    return render(
        <MemoryRouter initialEntries={['/week', '/nowhere']}>
            <Routes>
                <Route path="/week" element={<p>Week</p>} />
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
        </MemoryRouter>,
    ).container;
}

describe('NotFoundPage', () => {
    it('says the page is missing and offers the tasks', async () => {
        const container = renderPage();

        expect(screen.getByRole('heading', { name: t('notFound.title') })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: t('nav.backToTasks') })).toHaveAttribute('href', '/');
        expect(await axe(container)).toHaveNoViolations();
    });

    it('goes back to where the reader came from', async () => {
        renderPage();
        await userEvent.click(screen.getByRole('button', { name: t('notFound.back') }));

        expect(screen.getByText('Week')).toBeInTheDocument();
    });
});
