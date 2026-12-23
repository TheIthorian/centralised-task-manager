import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { TaskCard } from './TaskCard.js';
import type { TaskDto } from '@ctm/api-client';

const baseTask: TaskDto = {
    id: '1',
    title: 'Write tests',
    completed: false,
    source: 'todoist',
    sourceId: 'x1',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    priority: 1,
    tags: [],
    locations: [],
    relations: [],
    reminders: [],
    dueDateNotifiedAt: null,
};

const now = new Date(2026, 4, 12, 10, 0);

describe('TaskCard', () => {
    it('renders task title', () => {
        render(<TaskCard now={now} task={baseTask} onToggle={vi.fn()} onOpen={vi.fn()} />);
        expect(screen.getByText('Write tests')).toBeInTheDocument();
    });

    it('shows source badge', () => {
        render(<TaskCard now={now} task={baseTask} onToggle={vi.fn()} onOpen={vi.fn()} />);
        expect(screen.getByText('Todoist')).toBeInTheDocument();
    });

    it('renders no source badge when source is missing', () => {
        render(
            <TaskCard
                now={now}
                task={{ ...baseTask, source: undefined as never }}
                onToggle={vi.fn()}
                onOpen={vi.fn()}
            />,
        );
        expect(screen.queryByText('Todoist')).not.toBeInTheDocument();
        expect(screen.queryByText('Unknown')).not.toBeInTheDocument();
    });

    it('names the priority rather than abbreviating it', () => {
        render(<TaskCard now={now} task={baseTask} onToggle={vi.fn()} onOpen={vi.fn()} />);
        expect(screen.getByText('High priority')).toBeInTheDocument();
    });

    it('calls onToggle when checkbox clicked', async () => {
        const user = userEvent.setup();
        const onToggle = vi.fn();

        render(<TaskCard now={now} task={baseTask} onToggle={onToggle} onOpen={vi.fn()} />);
        await user.click(screen.getByRole('checkbox'));

        expect(onToggle).toHaveBeenCalledWith(true);
    });

    it('shows a completed task as checked', () => {
        render(<TaskCard now={now} task={{ ...baseTask, completed: true }} onToggle={vi.fn()} onOpen={vi.fn()} />);

        expect(screen.getByRole('checkbox')).toBeChecked();
    });

    it('says how late an unfinished task is', () => {
        const due = { date: '2026-05-10T00:00:00.000Z', timezone: null, recurrence: null };

        render(<TaskCard now={now} task={{ ...baseTask, due }} onToggle={vi.fn()} onOpen={vi.fn()} />);

        expect(screen.getByText(/2 days late/)).toBeInTheDocument();
    });
});
