import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ctm/ui';
import { MCP_CLIENTS, type McpClientId } from '../../lib/mcp-clients.js';
import { DetailSelect } from '../tasks/detail/DetailSelect.js';

type McpConnectorCardProps = {
    mcpUrl: string;
};

/** The address an assistant connects to, and the steps for whichever one the user picks. */
export function McpConnectorCard({ mcpUrl }: McpConnectorCardProps): React.JSX.Element {
    const { t } = useTranslation();
    const [clientId, setClientId] = useState<McpClientId>('claude');
    const [copied, setCopied] = useState(false);
    const client = MCP_CLIENTS.find((candidate) => candidate.id === clientId);

    const copy = async (text: string): Promise<void> => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const add = async (): Promise<void> => {
        const action = client?.buildAction({ mcpUrl });

        if (!action) return;

        if (action.kind === 'deeplink') {
            window.location.href = action.url;
            return;
        }

        if (action.kind === 'copy-command') {
            await copy(action.command);
            return;
        }

        await copy(mcpUrl);
        window.open(action.settingsUrl, '_blank', 'noopener,noreferrer');
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="max-w-[300px]">
                <DetailSelect
                    label={t('apps.assistant')}
                    value={clientId}
                    onChange={setClientId}
                    options={MCP_CLIENTS.map(({ id, label }) => ({ value: id, label }))}
                />
            </div>
            <p className="max-w-[60ch] text-sm text-fg">{t(`apps.steps.${clientId}`)}</p>
            <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => void add()}>{t('apps.addTo', { name: client?.label })}</Button>
                <code
                    data-testid="mcp-url"
                    className="min-w-0 max-w-full truncate rounded-ctm bg-nav-on-bg px-3 py-2 font-mono text-[13px] text-fg"
                >
                    {mcpUrl}
                </code>
                <Button variant="secondary" onClick={() => void copy(mcpUrl)}>
                    {copied ? t('common.copied') : t('apps.copyAddress')}
                </Button>
            </div>
        </div>
    );
}
