import type { BrandKey } from '@ctm/ui';

/** Server name written into a client's MCP config when it supports a one-click install. */
const SERVER_NAME = 'ctm';

/**
 * What clicking "Add to <client>" does.
 *
 * `deeplink` clients register a URL handler that writes the server into their own config.
 * The rest have no install link, so the URL (or CLI command) is copied and the client's
 * connector settings are opened for the user to paste into.
 */
export type McpClientAction =
    | { kind: 'deeplink'; url: string }
    | { kind: 'copy-url'; settingsUrl: string }
    | { kind: 'copy-command'; command: string };

export type McpClientId = 'claude' | 'claude-code' | 'cursor' | 'vscode' | 'chatgpt';

export type McpClient = {
    id: McpClientId;
    label: string;
    brand: BrandKey;
    /** How to add the server to this client. */
    buildAction: (params: { mcpUrl: string }) => McpClientAction;
};

/** Cursor takes a base64-encoded JSON config; `btoa` is safe here because URLs are ASCII. */
function cursorDeeplink({ mcpUrl }: { mcpUrl: string }): string {
    const config = btoa(JSON.stringify({ url: mcpUrl }));

    return `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${encodeURIComponent(config)}`;
}

function vsCodeDeeplink({ mcpUrl }: { mcpUrl: string }): string {
    const config = JSON.stringify({ name: SERVER_NAME, type: 'http', url: mcpUrl });

    return `vscode:mcp/install?${encodeURIComponent(config)}`;
}

export const MCP_CLIENTS: McpClient[] = [
    {
        id: 'claude',
        label: 'Claude',
        brand: 'claude',
        buildAction: () => ({ kind: 'copy-url', settingsUrl: 'https://claude.ai/settings/connectors' }),
    },
    {
        id: 'claude-code',
        label: 'Claude Code',
        brand: 'claude',
        buildAction: ({ mcpUrl }) => ({
            kind: 'copy-command',
            command: `claude mcp add --transport http ${SERVER_NAME} ${mcpUrl}`,
        }),
    },
    {
        id: 'cursor',
        label: 'Cursor',
        brand: 'cursor',
        buildAction: ({ mcpUrl }) => ({ kind: 'deeplink', url: cursorDeeplink({ mcpUrl }) }),
    },
    {
        id: 'vscode',
        label: 'VS Code',
        brand: 'vscode',
        buildAction: ({ mcpUrl }) => ({ kind: 'deeplink', url: vsCodeDeeplink({ mcpUrl }) }),
    },
    {
        id: 'chatgpt',
        label: 'ChatGPT',
        brand: 'chatgpt',
        buildAction: () => ({ kind: 'copy-url', settingsUrl: 'https://chatgpt.com/#settings/Connectors' }),
    },
];
