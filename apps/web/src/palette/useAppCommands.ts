import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CommandItem } from '@ctm/ui';
import { useAuth } from '../auth/AuthContext.js';
import { VIEW_ITEMS } from '../components/layout/nav-items.js';
import { useNow } from '../hooks/useNow.js';
import { useOpenTasks } from '../hooks/useOpenTasks.js';
import { formatDueLabel } from '../lib/format-task.js';
import { useDensity, type Density } from '../theme/DensityContext.js';
import { useTheme } from '../theme/ThemeContext.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';

/** A palette entry plus the thing it does. The palette itself only renders; the app acts. */
export type AppCommand = CommandItem & { run: () => void };

const DENSITY_LABEL_KEYS = {
    compact: 'palette.commands.densityCompact',
    comfortable: 'palette.commands.densityComfortable',
    spacious: 'palette.commands.densitySpacious',
} as const satisfies Record<Density, string>;

/**
 * Builds the command catalogue for the current session. Every entry is something the user
 * could already reach by pointing; the palette is a faster route to it, never the only one.
 */
export function useAppCommands(): AppCommand[] {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const { logout } = useAuth();
    const { theme, toggle } = useTheme();
    const { density, setDensity } = useDensity();
    const { select, setOverlay } = useWorkspace();
    const { data: tasks = [] } = useOpenTasks();
    const now = useNow();

    return useMemo((): AppCommand[] => {
        const go = (path: string): (() => void) => (): void => {
            void navigate(path);
        };

        const densityCommands = (Object.keys(DENSITY_LABEL_KEYS) as Density[]).map(
            (level): AppCommand => ({
                id: `density-${level}`,
                group: 'do',
                label: t(DENSITY_LABEL_KEYS[level]),
                hint: level === density ? t('palette.commands.currentHint') : undefined,
                keywords: 'density spacing rows',
                run: () => setDensity(level),
            }),
        );

        return [
            {
                id: 'do-new-task',
                group: 'do',
                label: t('tasks.newTask'),
                keywords: 'add create',
                run: () => setOverlay('newTask'),
            },
            ...VIEW_ITEMS.map(
                ({ key, path }): AppCommand => ({
                    id: `view-${key}`,
                    group: 'views',
                    label: t(`nav.${key}`),
                    run: go(path),
                }),
            ),
            ...tasks.map(
                (task): AppCommand => ({
                    id: `task-${task.id}`,
                    group: 'task',
                    label: task.title,
                    hint: formatDueLabel({ task, now, locale: i18n.language, t })?.label,
                    keywords: task.description ?? undefined,
                    run: () => select(task.id),
                }),
            ),
            {
                id: 'acct-connectors',
                group: 'acct',
                label: t('palette.commands.connectors'),
                keywords: 'todoist google notion sources integrations',
                run: go('/settings/connectors'),
            },
            {
                id: 'acct-profile',
                group: 'acct',
                label: t('palette.commands.profile'),
                keywords: 'account email password',
                run: go('/settings/profile'),
            },
            {
                id: 'acct-appearance',
                group: 'acct',
                label: t('settings.nav.appearance'),
                keywords: 'theme dark light density',
                run: go('/settings/appearance'),
            },
            {
                id: 'acct-notifications',
                group: 'acct',
                label: t('palette.commands.notificationPrefs'),
                keywords: 'reminders email push',
                run: go('/settings/notifications'),
            },
            {
                id: 'acct-authorized-apps',
                group: 'acct',
                label: t('palette.commands.authorizedApps'),
                keywords: 'oauth clients revoke cli mcp',
                run: go('/settings/authorized-apps'),
            },
            {
                id: 'do-theme',
                group: 'do',
                label: theme === 'dark' ? t('palette.commands.lightMode') : t('palette.commands.darkMode'),
                keywords: 'theme appearance contrast',
                run: toggle,
            },
            ...densityCommands,
            {
                id: 'do-logout',
                group: 'do',
                label: t('palette.commands.logout'),
                keywords: 'sign out session',
                run: () => void logout(),
            },
        ];
    }, [density, i18n.language, logout, navigate, now, select, setDensity, setOverlay, t, tasks, theme, toggle]);
}
