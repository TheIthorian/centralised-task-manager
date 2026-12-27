import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { NewTaskDialog } from '../components/tasks/NewTaskDialog.js';
import { renderInWorkspace } from '../test-render.js';
import { dueOn, makeTask } from '../test-tasks.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';
import { DayPage } from './DayPage.js';
import { TasksPage } from './TasksPage.js';
import { TimelinePage } from './TimelinePage.js';
import { WeekPage } from './WeekPage.js';

const api = {
    listTasks: vi.fn(),
    listNotifications: vi.fn(),
    createTask: vi.fn(),
    updateTask: vi.fn(),
    setFuzzyDeadline: vi.fn(),
    setTaskStatus: vi.fn(),
};

const session = { isOffline: false };

vi.mock('../auth/AuthContext.js', () => ({ useAuth: () => ({ api, ...session }) }));

const timed = makeTask({
    id: 'timed',
    title: 'Call the bank',
    ...dueOn(new Date(2026, 4, 12, 11, 0).toISOString()),
    duration: { amount: 60, unit: 'minute' },
});
const flexible = makeTask({
    id: 'flexible',
    title: 'Clean the fridge',
    fuzzyDeadline: { type: 'this_week', remindEvery: null },
});

/** The command palette opens the dialog this way, and still works offline. */
function OpenNewTask(): React.JSX.Element {
    const { setOverlay } = useWorkspace();

    return <button onClick={() => setOverlay('newTask')}>open dialog</button>;
}

describe('planning pages', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        session.isOffline = false;
        vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 4, 12, 9, 40) });
        api.listTasks.mockResolvedValue([timed, flexible]);
        api.listNotifications.mockResolvedValue([]);
        api.updateTask.mockResolvedValue(flexible);
        api.setFuzzyDeadline.mockResolvedValue(flexible);
        api.createTask.mockResolvedValue(makeTask({ id: 'new' }));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('schedules the selected task into a free slot, without dragging', async () => {
        renderInWorkspace({ ui: <DayPage />, path: '/day' });

        await userEvent.click(await screen.findByRole('button', { name: /Clean the fridge/, pressed: false }));
        await userEvent.click(screen.getByRole('button', { name: 'Schedule at 12:00 PM' }));

        await waitFor(() =>
            expect(api.updateTask).toHaveBeenCalledWith({
                id: 'flexible',
                dto: { due: { date: new Date(2026, 4, 12, 12, 0).toISOString(), recurrence: undefined } },
            }),
        );

        await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));

        await waitFor(() => expect(api.setFuzzyDeadline).toHaveBeenCalled());
    });

    it('shows tasks but offers no way to change them offline', async () => {
        session.isOffline = true;
        renderInWorkspace({ ui: <DayPage />, path: '/day' });

        await userEvent.click(await screen.findByRole('button', { name: /Clean the fridge/, pressed: false }));

        expect(screen.getByRole('checkbox', { name: 'Complete Clean the fridge' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'New task' })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /^Schedule at/ })).not.toBeInTheDocument();
    });

    it('refuses a new task offline and keeps what was typed', async () => {
        session.isOffline = true;
        renderInWorkspace({
            ui: (
                <>
                    <TasksPage />
                    <OpenNewTask />
                    <NewTaskDialog />
                </>
            ),
            path: '/tasks',
        });

        await userEvent.click(screen.getByRole('button', { name: 'open dialog' }));
        await userEvent.type(screen.getByLabelText('Task'), 'Buy milk');
        await userEvent.click(screen.getByRole('button', { name: 'Add task' }));

        expect(await screen.findByText(/nothing was changed/)).toBeInTheDocument();
        expect(screen.getByLabelText('Task')).toHaveValue('Buy milk');
        expect(api.createTask).not.toHaveBeenCalled();
    });

    it('says completed tasks are not saved for offline use', async () => {
        session.isOffline = true;
        api.listTasks.mockReturnValue(new Promise(() => {}));
        renderInWorkspace({ ui: <TasksPage />, path: '/tasks?filter=done' });

        expect(await screen.findByText('Not available offline')).toBeInTheDocument();
    });

    it('shows a failed write as a banner that can be dismissed', async () => {
        api.setTaskStatus.mockRejectedValue(new Error('offline'));
        renderInWorkspace({ ui: <DayPage />, path: '/day' });

        await userEvent.click(await screen.findByRole('checkbox', { name: 'Complete Clean the fridge' }));
        expect(await screen.findByText('That did not save')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        expect(screen.queryByText('That did not save')).not.toBeInTheDocument();
    });

    it('moves between days with the arrows', async () => {
        renderInWorkspace({ ui: <DayPage />, path: '/day' });

        await userEvent.keyboard('{ArrowRight}');
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Wednesday');

        await userEvent.click(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tuesday');
    });

    it('puts tasks on their day of the week, and windows above', async () => {
        renderInWorkspace({ ui: <WeekPage />, path: '/week' });

        const tuesday = await screen.findByRole('region', { name: /12/ });

        expect(within(tuesday).getByText('Call the bank')).toBeInTheDocument();
        expect(
            within(screen.getByRole('region', { name: 'Any day in this window' })).getByText('Clean the fridge'),
        ).toBeInTheDocument();
    });

    it('narrows the list by source and by text', async () => {
        api.listTasks.mockResolvedValue([timed, { ...flexible, source: 'notion' }]);
        renderInWorkspace({ ui: <TasksPage />, path: '/tasks?source=notion' });

        expect(await screen.findByRole('button', { name: 'Clean the fridge' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Call the bank' })).not.toBeInTheDocument();

        await userEvent.type(screen.getByRole('searchbox'), 'zzz');
        expect(await screen.findByText('No tasks match')).toBeInTheDocument();
    });

    it('says which column the table is sorted by', async () => {
        renderInWorkspace({ ui: <TasksPage />, path: '/tasks' });

        await userEvent.click(await screen.findByRole('button', { name: /^Task/ }));

        expect(screen.getByRole('columnheader', { name: /^Task/ })).toHaveAttribute('aria-sort', 'ascending');
    });

    it('adds a flexible task as a create followed by its window', async () => {
        renderInWorkspace({
            ui: (
                <>
                    <DayPage />
                    <NewTaskDialog />
                </>
            ),
            path: '/day',
        });

        await userEvent.click(screen.getByRole('button', { name: 'New task' }));

        const dialog = within(screen.getByRole('dialog', { name: 'New task' }));

        await userEvent.type(dialog.getByRole('textbox', { name: 'Task' }), 'Fix the gate');
        await userEvent.click(dialog.getByRole('radio', { name: 'In a window' }));
        await userEvent.click(dialog.getByRole('button', { name: 'Add task' }));

        await waitFor(() =>
            expect(api.setFuzzyDeadline).toHaveBeenCalledWith({
                id: 'new',
                dto: { type: 'this_week', remindEvery: undefined },
            }),
        );
        expect(api.createTask.mock.calls[0]?.[0].dto).toMatchObject({ title: 'Fix the gate', source: 'local' });
    });

    it.each([
        ['day', <DayPage key="day" />],
        ['week', <WeekPage key="week" />],
        ['timeline', <TimelinePage key="timeline" />],
        ['tasks', <TasksPage key="tasks" />],
    ])('has no accessibility violations on %s', async (path, ui) => {
        const container = renderInWorkspace({ ui, path: `/${path}` });

        await screen.findAllByText('Clean the fridge');

        expect(await axe(container)).toHaveNoViolations();
    });
});
