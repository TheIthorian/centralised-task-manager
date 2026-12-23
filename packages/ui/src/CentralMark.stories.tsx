import type { Meta, StoryObj } from '@storybook/react-vite';
import { CentralMark } from './CentralMark.js';

const meta = {
    title: 'Primitives/CentralMark',
    component: CentralMark,
} satisfies Meta<typeof CentralMark>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Row: Story = { args: { label: 'Central' } };
export const Large: Story = { args: { size: 32, label: 'Central' } };
