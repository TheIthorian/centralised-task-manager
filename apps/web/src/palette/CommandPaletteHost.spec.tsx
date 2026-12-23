import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommandPaletteHost } from './CommandPaletteHost.js';
import { renderInWorkspace } from '../test-render.js';
import { makeTask } from '../test-tasks.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';

const logout = vi.fn();
const api = { listTasks: vi.fn() };

vi.mock('../auth/AuthContext.js', () => ({
    useAuth: () => ({ api, logout }),
}));

function OpenSearch(): React.JSX.Element {
    const { setOverlay } = useWorkspace();

    return <button onClick={() => setOverlay('search')}>Open search</button>;
}

function renderHost(): void {
    renderInWorkspace({
        path: '/tasks',
        ui: (
            <>
                <OpenSearch />
                <CommandPaletteHost />
            </>
        ),
    });
}

describe('CommandPaletteHost', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.listTasks.mockResolvedValue([makeTask({ id: 't1', title: 'Renew home insurance' })]);
        localStorage.clear();
        document.documentElement.removeAttribute('data-density');
    });

    it('stays closed until the shortcut is pressed', async () => {
        renderHost();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        await userEvent.keyboard('{Meta>}k{/Meta}');

        expect(screen.getByRole('dialog', { name: 'Search and commands' })).toBeInTheDocument();
    });

    it('opens from a control, for anyone without a keyboard', async () => {
        renderHost();

        await userEvent.click(screen.getByRole('button', { name: 'Open search' }));

        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('navigates and closes when a view command is run', async () => {
        renderHost();

        await userEvent.keyboard('{Control>}k{/Control}');
        await userEvent.type(screen.getByRole('combobox'), 'timeline');
        await userEvent.keyboard('{Enter}');

        expect(screen.getByTestId('path')).toHaveTextContent('/timeline');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('applies a preference command without leaving the page', async () => {
        renderHost();

        await userEvent.keyboard('{Control>}k{/Control}');
        await userEvent.type(screen.getByRole('combobox'), 'density: compact');
        await userEvent.keyboard('{Enter}');

        expect(document.documentElement).toHaveAttribute('data-density', 'compact');
        expect(screen.getByTestId('path')).toHaveTextContent('/tasks');
    });

    it('finds a task and opens it', async () => {
        renderHost();

        await userEvent.keyboard('{Control>}k{/Control}');
        await userEvent.type(screen.getByRole('combobox'), 'insurance');
        await screen.findByRole('option', { name: /Renew home insurance/ });
        await userEvent.keyboard('{Enter}');

        expect(screen.getByTestId('path')).toHaveTextContent('/tasks?taskId=t1');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes on escape', async () => {
        renderHost();

        await userEvent.keyboard('{Control>}k{/Control}');
        await userEvent.keyboard('{Escape}');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});
