import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select.js';

describe('Select', () => {
    it('is a named combobox that reports the chosen option', async () => {
        const onChange = vi.fn();

        const { container } = render(
            <Select aria-label="Do it by" onChange={(event) => onChange(event.target.value)}>
                <option value="week">This week</option>
                <option value="month">This month</option>
            </Select>,
        );

        await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Do it by' }), 'month');

        expect(onChange).toHaveBeenCalledWith('month');
        expect(await axe(container)).toHaveNoViolations();
    });

    it('ignores input while disabled', async () => {
        const onChange = vi.fn();

        render(
            <Select aria-label="Do it by" disabled onChange={onChange}>
                <option value="week">This week</option>
                <option value="month">This month</option>
            </Select>,
        );

        await userEvent.selectOptions(screen.getByRole('combobox'), 'month');

        expect(onChange).not.toHaveBeenCalled();
    });
});
