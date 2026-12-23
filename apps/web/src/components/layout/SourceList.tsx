import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ConnectorType } from '@ctm/api-client';
import type { ConnectorHealthDto, ConnectorStatusDto } from '@ctm/api-client';
import { useAuth } from '../../auth/AuthContext.js';
import { useOpenTasks } from '../../hooks/useOpenTasks.js';
import { SourceMark } from '../tasks/SourceMark.js';

/** Where tasks come from, how many are open in each, and which connections need attention. */
export function SourceList(): React.JSX.Element {
    const { t } = useTranslation();
    const { api } = useAuth();
    const { data: tasks = [] } = useOpenTasks();
    const { data: connectors = [] } = useQuery({ queryKey: ['connectors'], queryFn: () => api.listConnectors() });
    const connected = connectors.filter(
        (connector) => connector.connectorType === ConnectorType.TaskSync && connector.accounts.length > 0,
    );
    const { data: health = [] } = useQuery({
        queryKey: ['connectors', 'health'],
        queryFn: () => api.getConnectorHealth(),
        enabled: connected.length > 0,
    });

    const rows = [
        ...connected.map((connector) => ({ source: connector.source, problem: problemOf({ connector, health }) })),
        { source: 'local', problem: null },
    ];

    return (
        <section aria-labelledby="sidebar-sources" className="mt-5 flex flex-col gap-0.5">
            <h2 id="sidebar-sources" className="px-2.5 pb-1 text-[13px] font-medium text-muted">
                {t('nav.sources')}
            </h2>
            {rows.map(({ source, problem }) => (
                <Link
                    key={source}
                    to={problem ? '/settings/connectors' : `/tasks?source=${source}`}
                    className="flex min-h-[34px] items-center gap-2.5 rounded-ctm px-2.5 py-1 text-sm font-medium text-nav-fg transition-colors duration-press hover:bg-nav-on-bg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                >
                    <span className="flex min-w-0 flex-1 flex-col">
                        <SourceMark source={source} size={16} named />
                        {problem && <span className="pl-6 text-xs font-normal text-warn">{t(`nav.${problem}`)}</span>}
                    </span>
                    <span className="text-[13px] font-normal tabular-nums text-muted">
                        {tasks.filter((task) => task.source === source).length}
                    </span>
                </Link>
            ))}
            <Link
                to="/settings/connectors"
                className="rounded-ctm px-2.5 py-1.5 text-[13px] font-medium text-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            >
                {t('nav.addSource')}
            </Link>
        </section>
    );
}

function problemOf({
    connector,
    health,
}: {
    connector: ConnectorStatusDto;
    health: ConnectorHealthDto[];
}): 'needsSetup' | 'needsReconnect' | null {
    if (connector.accounts.some((account) => account.setupRequired)) return 'needsSetup';

    const ids = new Set(connector.accounts.map((account) => account.connectionId));

    return health.some((result) => !result.healthy && ids.has(result.connectionId)) ? 'needsReconnect' : null;
}
