import type { Meta, StoryObj } from '@storybook/react-vite';
import { Icon } from './Icon.js';

const meta = {
    title: 'Primitives/Icon',
    component: Icon,
} satisfies Meta<typeof Icon>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Day: Story = { args: { name: 'day' } };
export const Timeline: Story = { args: { name: 'timeline' } };
export const Settings: Story = { args: { name: 'settings', size: 24 } };
