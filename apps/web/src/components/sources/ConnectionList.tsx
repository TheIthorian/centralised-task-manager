import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { BrandIcon, Button } from '@ctm/ui';
import type { ConnectorAccountDto, ConnectorHealthDto, ConnectorStatusDto, TaskDto } from '@ctm/api-client';
import { accountName, problemOf } from '../../lib/connection-status.js';
import { getSourceBrand, getSourceLabel } from '../../lib/source-labels.js';

type ConnectionListProps = {
    title: string;
    connectors: ConnectorStatusDto[];
    health: ConnectorHealthDto[];
    /** Open tasks, for the count beside each account. Left out for channels that carry none. */
    tasks?: TaskDto[];
    selectedId: string | null;
    onSelect: (connectionId: string) => void;
    onConnect: (source: string) => void;
    connecting: boolean;
};

/** Connected accounts, followed by the ones that could be added. */
export function ConnectionList({
    title,
    connectors,
    health,
    tasks,
    selectedId,
    onSelect,
    onConnect,
    connecting,
}: ConnectionListProps): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <section aria-label={title}>
            <h2 className="border-b border-line px-3 pb-2 text-[13px] font-medium text-muted">{title}</h2>
            <ul>
                {connectors.flatMap((connector) =>
                    connector.accounts.map((account) => (
                        <AccountRow
                            key={account.connectionId}
                            source={connector.source}
                            account={account}
                            problem={problemOf({ account, health })}
                            openCount={tasks && countOpen({ tasks, connector, account })}
                            selected={selectedId === account.connectionId}
                            onSelect={() => onSelect(account.connectionId)}
                        />
                    )),
                )}
                {connectors.map((connector) => {
                    const source = getSourceLabel(connector.source);

                    return (
                        <li
                            key={connector.source}
                            className="flex min-h-14 items-center gap-3.5 border-b border-hair px-3 py-2"
                        >
                            <SourceIcon source={connector.source} />
                            <span className="min-w-0 flex-1 text-sm font-medium text-fg">
                                {connector.accounts.length > 0 ? t('connections.another', { source }) : source}
                            </span>
                            <Button
                                variant="secondary"
                                disabled={connecting}
                                onClick={() => onConnect(connector.source)}
                                aria-label={t('connections.connectSource', { source })}
                            >
                                {t('connections.connect')}
                            </Button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function AccountRow({
    source,
    account,
    problem,
    openCount,
    selected,
    onSelect,
}: {
    source: string;
    account: ConnectorAccountDto;
    problem: ReturnType<typeof problemOf>;
    openCount?: number;
    selected: boolean;
    onSelect: () => void;
}): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <li className="border-b border-hair">
            <button
                type="button"
                onClick={onSelect}
                aria-pressed={selected}
                className={clsx(
                    'flex min-h-16 w-full cursor-pointer items-center gap-3.5 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                    selected ? 'bg-selected' : 'hover:bg-nav-bg',
                )}
            >
                <SourceIcon source={source} />
                <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium text-fg">{getSourceLabel(source)}</span>
                    <span className="truncate text-[13px] text-muted">{accountName(account)}</span>
                </span>
                {problem ? (
                    <span className="shrink-0 text-[13px] font-medium text-warn">{t(`nav.${problem}`)}</span>
                ) : (
                    openCount !== undefined && (
                        <span className="shrink-0 text-[13px] text-muted">
                            {t('connections.openTasks', { count: openCount })}
                        </span>
                    )
                )}
            </button>
        </li>
    );
}

function SourceIcon({ source }: { source: string }): React.JSX.Element | null {
    const brand = getSourceBrand(source);

    return brand && <BrandIcon brand={brand} size={20} />;
}

/** Open tasks from one account, or undefined where some tasks do not say which account they are from. */
function countOpen({
    tasks,
    connector,
    account,
}: {
    tasks: TaskDto[];
    connector: ConnectorStatusDto;
    account: ConnectorAccountDto;
}): number | undefined {
    const fromSource = tasks.filter((task) => task.source === connector.source);

    if (connector.accounts.length === 1) return fromSource.length;
    if (fromSource.some((task) => !task.externalAccountId)) return undefined;

    return fromSource.filter((task) => task.externalAccountId === account.externalAccountId).length;
}
