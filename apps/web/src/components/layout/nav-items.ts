import type { IconName } from '@ctm/ui';

type NavItem<K extends string> = { key: K; path: string; icon: IconName };

export const VIEW_ITEMS = [
    { key: 'day', path: '/day', icon: 'day' },
    { key: 'week', path: '/week', icon: 'week' },
    { key: 'timeline', path: '/timeline', icon: 'timeline' },
    { key: 'tasks', path: '/tasks', icon: 'list' },
] as const satisfies readonly NavItem<string>[];

export const SETTINGS_ITEMS = [
    { key: 'connections', path: '/settings/connectors', icon: 'link' },
    { key: 'notifications', path: '/settings/notifications', icon: 'bell' },
    { key: 'apps', path: '/settings/authorized-apps', icon: 'apps' },
    { key: 'appearance', path: '/settings/appearance', icon: 'appearance' },
    { key: 'account', path: '/settings/profile', icon: 'account' },
] as const satisfies readonly NavItem<string>[];
