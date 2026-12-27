import { Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext.js';
import { useNotificationSocket } from '../../hooks/useNotificationSocket.js';
import { CommandPaletteHost } from '../../palette/CommandPaletteHost.js';
import { WorkspaceProvider } from '../../workspace/WorkspaceContext.js';
import { NewTaskDialog } from '../tasks/NewTaskDialog.js';
import { TaskDetailHost } from '../tasks/TaskDetailHost.js';
import { BottomTabs } from './BottomTabs.js';
import { OfflineBanner } from './OfflineBanner.js';
import { Sidebar } from './Sidebar.js';

/** The signed-in layout: navigation, the page, and the open task beside it. */
export function AppShell(): React.JSX.Element {
    const { t } = useTranslation();
    const { api, isOffline } = useAuth();
    const { pathname } = useLocation();

    useNotificationSocket({ api, enabled: !isOffline });

    return (
        <WorkspaceProvider>
            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-ctm focus:bg-raised focus:px-3 focus:py-2 focus:text-accent focus:shadow-overlay"
            >
                {t('common.skipToContent')}
            </a>
            <div className="flex min-h-dvh bg-bg">
                <Sidebar />
                <main
                    id="main"
                    tabIndex={-1}
                    className="flex min-w-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] outline-none md:h-dvh md:overflow-y-auto md:pb-0"
                >
                    {isOffline && <OfflineBanner />}
                    <Outlet />
                </main>
                {!pathname.startsWith('/settings') && <TaskDetailHost />}
                <BottomTabs />
                <CommandPaletteHost />
                <NewTaskDialog />
            </div>
        </WorkspaceProvider>
    );
}
