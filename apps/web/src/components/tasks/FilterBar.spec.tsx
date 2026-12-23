import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterBar, type FilterBarProps } from './FilterBar.js';
import type { Condition } from '../../lib/task-conditions.js';

function renderBar(overrides: Partial<FilterBarProps> = {}): {
    onToggleCondition: (condition: Condition) => void;
    onClearConditions: () => void;
} {
    const onToggleCondition = vi.fn();
    const onClearConditions = vi.fn();

    render(
        <FilterBar
            filter="all"
            onFilterChange={vi.fn()}
            conditions={[]}
            onToggleCondition={onToggleCondition}
            onClearConditions={onClearConditions}
            sources={['local', 'todoist']}
            text=""
            onTextChange={vi.fn()}
            {...overrides}
        />,
    );

    return { onToggleCondition, onClearConditions };
}

async function openMenu(): Promise<void> {
    await userEvent.click(screen.getByRole('button', { name: /Filter/ }));
}

describe('FilterBar', () => {
    it('keeps the server side slices as one control and puts the conditions behind a menu', () => {
        renderBar();

        expect(screen.getByRole('radio', { name: 'Upcoming' })).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'Late' })).not.toBeInTheDocument();
    });

    it('reports which conditions are applied', async () => {
        renderBar({ conditions: [{ kind: 'due', value: 'overdue' }] });

        await openMenu();

        expect(screen.getByRole('checkbox', { name: 'Late' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'No due date' })).not.toBeChecked();
    });

    it('only offers sources that are actually present', async () => {
        renderBar();

        await openMenu();

        expect(screen.getByRole('checkbox', { name: 'Todoist' })).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'Google Tasks' })).not.toBeInTheDocument();
    });

    it('hands the toggled condition back rather than filtering itself', async () => {
        const { onToggleCondition } = renderBar();

        await openMenu();
        await userEvent.click(screen.getByRole('checkbox', { name: 'Due today' }));

        expect(onToggleCondition).toHaveBeenCalledWith({ kind: 'due', value: 'today' });
    });

    it('clears everything from inside the menu', async () => {
        const { onClearConditions } = renderBar({ conditions: [{ kind: 'due', value: 'overdue' }] });

        await openMenu();
        await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

        expect(onClearConditions).toHaveBeenCalled();
    });

    it('names every source the app can sync', async () => {
        renderBar({ sources: ['google_tasks', 'notion'] });

        await openMenu();

        expect(screen.getByRole('checkbox', { name: 'Google Tasks' })).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Notion' })).toBeInTheDocument();
    });

    it('hands back what is typed', async () => {
        const onTextChange = vi.fn();

        renderBar({ onTextChange });

        await userEvent.type(screen.getByRole('searchbox', { name: 'Filter by text' }), 'x');

        expect(onTextChange).toHaveBeenCalledWith('x');
    });
});
