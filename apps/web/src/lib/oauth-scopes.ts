// i18next reads a colon as a namespace separator, so a scope cannot be a key as it stands.
export const SCOPE_LABEL_KEYS = {
    openid: 'oauth.consent.scopes.openid',
    'tasks:read': 'oauth.consent.scopes.tasks_read',
    'tasks:write': 'oauth.consent.scopes.tasks_write',
    'connectors:read': 'oauth.consent.scopes.connectors_read',
    'connectors:write': 'oauth.consent.scopes.connectors_write',
    'connectors:sync': 'oauth.consent.scopes.connectors_sync',
    'notifications:read': 'oauth.consent.scopes.notifications_read',
    'notification-config:read': 'oauth.consent.scopes.notification-config_read',
    'notification-config:write': 'oauth.consent.scopes.notification-config_write',
    'profile:read': 'oauth.consent.scopes.profile_read',
    'profile:write': 'oauth.consent.scopes.profile_write',
} as const;

export const RESOURCE_LABEL_KEYS = {
    tasks: 'oauth.consent.resources.tasks',
    connectors: 'oauth.consent.resources.connectors',
    notifications: 'oauth.consent.resources.notifications',
    'notification-config': 'oauth.consent.resources.notification-config',
    profile: 'oauth.consent.resources.profile',
} as const;

export type ScopeName = keyof typeof SCOPE_LABEL_KEYS;
export type ResourceName = keyof typeof RESOURCE_LABEL_KEYS;

/** Narrows an arbitrary scope string to one the app knows how to describe. */
export function isKnownScope(scope: string): scope is ScopeName {
    return scope in SCOPE_LABEL_KEYS;
}
