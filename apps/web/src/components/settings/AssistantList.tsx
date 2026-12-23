import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandIcon, Button, type BrandKey } from '@ctm/ui';
import { MCP_CLIENTS, type McpClient, type McpClientAction } from '../../lib/mcp-clients.js';

const COPIED_MS = 6000;
const OTHER_ID = 'other';

type AssistantListProps = {
    mcpUrl: string;
};

/** Assistants that can be given access, each with its own way in, and the bare address for any other. */
export function AssistantList({ mcpUrl }: AssistantListProps): React.JSX.Element {
    const { t } = useTranslation();
    const titleId = useId();
    const [copiedId, setCopiedId] = useState<string | null>(null);

    useEffect(() => {
        if (!copiedId) return undefined;

        const timer = setTimeout(() => setCopiedId(null), COPIED_MS);

        return () => clearTimeout(timer);
    }, [copiedId]);

    const copy = async ({ id, text }: { id: string; text: string }): Promise<void> => {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
    };

    const connect = async ({ client, action }: { client: McpClient; action: McpClientAction }): Promise<void> => {
        if (action.kind === 'deeplink') {
            window.location.href = action.url;
            return;
        }

        if (action.kind === 'copy-command') {
            await copy({ id: client.id, text: action.command });
            return;
        }

        await copy({ id: client.id, text: mcpUrl });
        window.open(action.settingsUrl, '_blank', 'noopener,noreferrer');
    };

    return (
        <section aria-labelledby={titleId}>
            <h3 id={titleId} className="border-b border-line pb-2 text-sm font-semibold text-fg">
                {t('apps.connectTitle')}
            </h3>
            <ul>
                {MCP_CLIENTS.map((client) => {
                    const action = client.buildAction({ mcpUrl });
                    const isCommand = action.kind === 'copy-command';
                    const copiedText = isCommand
                        ? t('apps.commandCopied')
                        : t('apps.addressCopied', { name: client.label });

                    return (
                        <AssistantRow
                            key={client.id}
                            brand={client.brand}
                            name={client.label}
                            step={copiedId === client.id ? copiedText : t(`apps.steps.${client.id}`)}
                        >
                            <Button
                                variant="secondary"
                                aria-label={isCommand ? undefined : t('apps.connectName', { name: client.label })}
                                onClick={() => void connect({ client, action })}
                            >
                                {isCommand ? t('apps.copyCommand') : t('apps.connect')}
                            </Button>
                        </AssistantRow>
                    );
                })}
                <AssistantRow brand="mcp" name={t('apps.other')} step={t('apps.otherStep')} detail={mcpUrl}>
                    <Button variant="secondary" onClick={() => void copy({ id: OTHER_ID, text: mcpUrl })}>
                        {copiedId === OTHER_ID ? t('common.copied') : t('apps.copyAddress')}
                    </Button>
                </AssistantRow>
            </ul>
        </section>
    );
}

function AssistantRow({
    brand,
    name,
    step,
    detail,
    children,
}: {
    brand: BrandKey;
    name: string;
    step: string;
    detail?: string;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <li className="flex items-center gap-3.5 border-b border-hair py-3">
            <BrandIcon brand={brand} size={20} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-fg">{name}</span>
                <span aria-live="polite" className="text-[13px] text-muted">
                    {step}
                </span>
                {detail && <code className="break-all pt-0.5 font-mono text-[13px] text-fg">{detail}</code>}
            </div>
            <div className="shrink-0">{children}</div>
        </li>
    );
}
