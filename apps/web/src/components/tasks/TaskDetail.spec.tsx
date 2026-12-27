import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SyncMode, type TaskDto } from '@ctm/api-client';
import { renderInWorkspace } from '../../test-render.js';
import { dueOn, makeTask } from '../../test-tasks.js';
import { TaskDetailHost } from './TaskDetailHost.js';

const api = {
    listTasks: vi.fn(),
    getTask: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn(),
    setTaskStatus: vi.fn(),
    setFuzzyDeadline: vi.fn(),
    listConnectors: vi.fn(),
};

vi.mock('../../auth/AuthContext.js', () => ({ useAuth: () => ({ api }) }));

const dated = makeTask({ id: 't1', title: 'Renew insurance', ...dueOn('2026-05-14T00:00:00.000Z', 'FREQ=YEARLY') });

async function open(task: TaskDto = dated): Promise<void> {
    api.listTasks.mockResolvedValue([task]);
    renderInWorkspace({ ui: <TaskDetailHost />, path: `/day?taskId=${task.id}` });
    await screen.findByRole('textbox', { name: 'Title' });
}

describe('task detail', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.updateTask.mockResolvedValue(dated);
        api.setFuzzyDeadline.mockResolvedValue(dated);
        api.setTaskStatus.mockResolvedValue(dated);
        api.deleteTask.mockResolvedValue(undefined);
        api.listConnectors.mockResolvedValue([]);
    });

    it('leaves the date alone when only the title changed', async () => {
        await open();

        await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), ' today');
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        await screen.findByText('Changes saved');
        expect(api.updateTask).toHaveBeenCalledTimes(1);
        expect(api.updateTask.mock.calls[0]?.[0].dto).toMatchObject({ title: 'Renew insurance today' });
        expect(api.updateTask.mock.calls[0]?.[0].dto).not.toHaveProperty('due');
        expect(api.setFuzzyDeadline).not.toHaveBeenCalled();
    });

    it.each([
        { mode: SyncMode.TwoWay, note: /are sent to Todoist.*this task repeats/ },
        { mode: SyncMode.TickOff, note: /also completes it in Todoist/ },
        { mode: undefined, note: /is not connected/ },
    ])('says where changes go when the account is $mode', async ({ mode, note }) => {
        const accounts = mode ? [{ externalAccountId: 'acct', syncMode: mode }] : [];
        api.listConnectors.mockResolvedValue([{ source: 'todoist', accounts }]);

        await open({ ...dated, source: 'todoist', externalAccountId: 'acct' });

        expect(await screen.findByText(note)).toBeInTheDocument();
    });

    it('turns a date into a window', async () => {
        await open();

        await userEvent.click(screen.getByRole('radio', { name: 'In a window' }));
        await userEvent.selectOptions(screen.getByLabelText('Do it by'), 'this_month');
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(api.setFuzzyDeadline).toHaveBeenCalledWith({
                id: 't1',
                dto: { type: 'this_month', remindEvery: undefined },
            }),
        );
    });

    it('sends a time of day as an instant and keeps the repeat', async () => {
        await open();

        await userEvent.type(screen.getByLabelText('Time (optional)'), '09:30');
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(api.updateTask).toHaveBeenCalledWith({
                id: 't1',
                dto: { due: { date: new Date(2026, 4, 14, 9, 30).toISOString(), recurrence: 'FREQ=YEARLY' } },
            }),
        );
    });

    it('completes with an undo that is a second call', async () => {
        await open();

        await userEvent.click(screen.getByRole('button', { name: 'Complete' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));

        await waitFor(() => expect(api.setTaskStatus).toHaveBeenCalledTimes(2));
        expect(api.setTaskStatus.mock.calls.map(([call]) => call.dto.status)).toEqual(['done', 'open']);
    });

    it('asks before deleting, then closes', async () => {
        await open();

        await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(api.deleteTask).not.toHaveBeenCalled();

        await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));

        await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/day$/));
        expect(api.deleteTask).toHaveBeenCalledWith({ id: 't1' });
    });

    it('says why a save failed and keeps what was typed', async () => {
        api.updateTask.mockRejectedValue(new Error('offline'));
        await open();

        await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), '!');
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Not saved')).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Renew insurance!');
    });

    it('opens a completed task that is not in the open list', async () => {
        api.listTasks.mockResolvedValue([]);
        api.getTask.mockResolvedValue({ ...dated, completed: true });
        renderInWorkspace({ ui: <TaskDetailHost />, path: '/day?highlightTaskId=t1' });

        expect(await screen.findByRole('button', { name: 'Reopen' })).toBeInTheDocument();
    });
});
