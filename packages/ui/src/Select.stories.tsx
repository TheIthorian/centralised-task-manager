import type { Meta, StoryObj } from '@storybook/react-vite';
import { Select } from './Select.js';

const meta = {
    title: 'Primitives/Select',
    component: Select,
    args: {
        'aria-label': 'Do it by',
        children: (
            <>
                <option>This week</option>
                <option>This month</option>
            </>
        ),
    },
} satisfies Meta<typeof Select>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
