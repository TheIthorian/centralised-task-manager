import type { Meta, StoryObj } from '@storybook/react-vite';
import { WindowBar } from './WindowBar.js';

const meta = {
    title: 'Tasks/WindowBar',
    component: WindowBar,
} satisfies Meta<typeof WindowBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const JustOpened: Story = { args: { elapsed: 0, label: '6 days left' } };
export const Closing: Story = { args: { elapsed: 0.85, label: 'Last day' } };
