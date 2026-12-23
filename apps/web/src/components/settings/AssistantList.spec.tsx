import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssistantList } from './AssistantList.js';

const MCP_URL = 'https://mcp.example.com';
const writeText = vi.fn(async () => undefined);

describe('AssistantList', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(navigator, { clipboard: { writeText } });
        render(<AssistantList mcpUrl={MCP_URL} />);
    });

    it('offers every assistant at once, with nothing shown as chosen', () => {
        const names = ['Connect Claude', 'Copy command', 'Connect Cursor', 'Connect VS Code', 'Connect ChatGPT'];

        for (const name of names) expect(screen.getByRole('button', { name })).toBeInTheDocument();

        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });

    it('copies the address, opens the settings and says what to do next', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);

        await userEvent.click(screen.getByRole('button', { name: 'Connect ChatGPT' }));

        expect(await screen.findByText("Address copied. Paste it in ChatGPT's settings.")).toBeInTheDocument();
        expect(writeText).toHaveBeenCalledWith(MCP_URL);
        expect(open).toHaveBeenCalledWith('https://chatgpt.com/#settings/Connectors', '_blank', 'noopener,noreferrer');
    });

    it('copies the command for Claude Code', async () => {
        await userEvent.click(screen.getByRole('button', { name: 'Copy command' }));

        expect(await screen.findByText(/^Command copied/)).toBeInTheDocument();
        expect(writeText).toHaveBeenCalledWith(`claude mcp add --transport http ctm ${MCP_URL}`);
    });

    it('shows and copies the address for any other assistant', async () => {
        expect(screen.getByText(MCP_URL)).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Copy address' }));

        expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
        expect(writeText).toHaveBeenCalledWith(MCP_URL);
    });
});
