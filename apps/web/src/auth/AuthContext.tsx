import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TokenPair, UserDto } from '@ctm/api-client';
import { WebApiClient } from '../api/web-api-client.js';
import { useToast } from '../toast/ToastContext.js';
import config from '../config.js';
import { keepOfflineCopy, restoreOfflineCopy } from '../offline/offline-copy.js';
import { deleteOfflineCopy } from '../offline/offline-store.js';

type AuthContextValue = {
    user: UserDto | null;
    isLoading: boolean;
    /** The server cannot be reached. Tasks on screen may be old, and nothing can be changed. */
    isOffline: boolean;
    api: WebApiClient;
    login: (email: string, password: string) => Promise<void>;
    register: (name: string, email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
    updateUser: (user: UserDto) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const UNAUTHORIZED = 401;

const RECONNECT_INTERVAL_MS = 10_000;

/** Set when signing out never reached the server, which still holds the session. */
const PENDING_SIGN_OUT_KEY = 'ctm.pendingSignOut';

/** Written on signing out, because `storage` events are how other tabs hear of it. */
const SIGNED_OUT_KEY = 'ctm.signedOutAt';

type AuthProviderProps = {
    children: ReactNode;
    /** Keep open tasks on this device, and start from them when the server cannot be reached. */
    offlineCopyEnabled: boolean;
};

/** Provides auth state. Wrap your router tree with this. */
export function AuthProvider({ children, offlineCopyEnabled }: AuthProviderProps): React.JSX.Element {
    const [user, setUser] = useState<UserDto | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isOffline, setIsOffline] = useState(false);
    // Held in state (not storage) purely so React re-renders when the token changes;
    // consumers that need the value read it via `api.getAccessToken()`.
    const [, setAccessToken] = useState<string | null>(null);
    const { showToast } = useToast();
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const bootstrapRef = useRef<Promise<void> | null>(null);
    const isMountedRef = useRef(false);
    const userRef = useRef<UserDto | null>(null);
    // The user came from this device, so the server has yet to confirm the session.
    const isRestoredRef = useRef(false);

    const applyUser = (nextUser: UserDto | null): void => {
        userRef.current = nextUser;
        setUser(nextUser);
    };

    const endSession = async (): Promise<void> => {
        applyUser(null);
        isRestoredRef.current = false;
        setIsOffline(false);
        api.clearTokens();
        queryClient.clear();
        await deleteOfflineCopy();
    };

    const confirmSession = (result: TokenPair): void => {
        if (userRef.current && userRef.current.id !== result.user.id) queryClient.clear();

        isRestoredRef.current = false;
        setAccessToken(result.accessToken);
        applyUser(result.user);
        setIsOffline(false);
    };

    /** Whoever used this browser before may not have signed out, so nothing of theirs is kept. */
    const startSession = async (result: TokenPair): Promise<void> => {
        queryClient.clear();
        await deleteOfflineCopy();
        localStorage.removeItem(PENDING_SIGN_OUT_KEY);
        confirmSession(result);
    };

    const handleUnauthorized = (): void => {
        void endSession().finally(() => {
            window.location.href = '/login';
        });
    };

    // Recreating this per render would drop in-flight refresh state and re-run the
    // bootstrap effect below.
    const api = useMemo(
        () =>
            new WebApiClient({
                baseUrl: config.apiUrl,
                accessToken: null,
                onTokens: (nextTokens) => {
                    setAccessToken(nextTokens.accessToken);
                },
                onUnauthorized: handleUnauthorized,
                onUnreachable: () => {
                    if (userRef.current) setIsOffline(true);
                },
                onError: (error) => {
                    if (error.code === 'rate_limited') {
                        showToast({
                            title: t('errors.rateLimited.title'),
                            description: error.retryAfterSeconds
                                ? t('errors.rateLimited.retryIn', { seconds: error.retryAfterSeconds })
                                : t('errors.rateLimited.retryShortly'),
                            dedupeKey: 'rate_limited',
                        });
                    }
                },
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [],
    );

    const bootstrap = async (): Promise<void> => {
        if (localStorage.getItem(PENDING_SIGN_OUT_KEY)) {
            await signOutOnServer();

            return;
        }

        try {
            const result = await api.refresh();

            if (isMountedRef.current) confirmSession(result);
        } catch (error) {
            if (!isMountedRef.current) return;

            if (statusOf(error) === UNAUTHORIZED) await endSession();
            else if (offlineCopyEnabled && isUnreachable(error)) await startOffline();
        }
    };

    const startOffline = async (): Promise<void> => {
        const savedUser = await restoreOfflineCopy(queryClient);

        if (!savedUser || !isMountedRef.current) return;

        isRestoredRef.current = true;
        applyUser(savedUser);
        setIsOffline(true);
    };

    const signOutOnServer = async (): Promise<void> => {
        try {
            await api.logout();
            localStorage.removeItem(PENDING_SIGN_OUT_KEY);
        } catch (error) {
            // Looking logged in after clicking logout is worse than a stale server token.
            if (isUnreachable(error)) localStorage.setItem(PENDING_SIGN_OUT_KEY, 'true');
            else localStorage.removeItem(PENDING_SIGN_OUT_KEY);
        }
    };

    useEffect(() => {
        // Refresh tokens rotate, so two bootstraps would 401 the second one and log out a
        // valid session — which StrictMode's double-invoke causes in dev. `bootstrapRef`
        // shares one in-flight promise; `isMountedRef` lets whichever invocation is live
        // when it resolves apply the result.
        isMountedRef.current = true;

        bootstrapRef.current ??= bootstrap().finally(() => {
            if (isMountedRef.current) setIsLoading(false);

            bootstrapRef.current = null;
        });

        return () => {
            isMountedRef.current = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api]);

    useEffect(() => {
        if (!offlineCopyEnabled) {
            void deleteOfflineCopy();

            return;
        }

        return keepOfflineCopy({ queryClient, getUser: () => userRef.current });
    }, [offlineCopyEnabled, queryClient]);

    useEffect(() => {
        const handleOffline = (): void => {
            if (userRef.current) setIsOffline(true);
        };
        const handleStorage = (event: StorageEvent): void => {
            if (event.key === SIGNED_OUT_KEY && userRef.current) void endSession();
        };

        window.addEventListener('offline', handleOffline);
        window.addEventListener('storage', handleStorage);

        return () => {
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener('storage', handleStorage);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!isOffline) return;

        const reconnect = async (): Promise<void> => {
            if (!navigator.onLine) return;

            try {
                // Asked first because a refresh rotates the cookie, and losing its answer on a weak
                // connection would end the session.
                await api.getAppConfig();

                const result = isRestoredRef.current ? await api.refresh() : null;

                if (!userRef.current) return;

                if (result) confirmSession(result);
                else setIsOffline(false);

                await queryClient.invalidateQueries();
            } catch (error) {
                if (statusOf(error) === UNAUTHORIZED) await endSession();
            }
        };
        const handleOnline = (): void => void reconnect();
        const timer = setInterval(handleOnline, RECONNECT_INTERVAL_MS);

        window.addEventListener('online', handleOnline);

        return () => {
            clearInterval(timer);
            window.removeEventListener('online', handleOnline);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api, isOffline, queryClient]);

    const login = async (email: string, password: string): Promise<void> => {
        await startSession(await api.login({ email, password }));
    };

    const register = async (name: string, email: string, password: string): Promise<void> => {
        await startSession(await api.register({ name, email, password }));
    };

    const logout = async (): Promise<void> => {
        await signOutOnServer();
        await endSession();
        localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()));
    };

    const updateUser = (nextUser: UserDto): void => {
        applyUser(nextUser);
    };

    return (
        <AuthContext.Provider value={{ user, isLoading, isOffline, api, login, register, logout, updateUser }}>
            {children}
        </AuthContext.Provider>
    );
}

/** Returns auth context. Must be used inside AuthProvider. */
export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext);

    if (!ctx) throw new Error('useAuth must be used inside AuthProvider');

    return ctx;
}

/** Whether the request failed before the API could answer it, including at the proxy in front of it. */
function isUnreachable(error: unknown): boolean {
    const status = statusOf(error);

    return status === 0 || (status !== null && status >= 500);
}

function statusOf(error: unknown): number | null {
    if (typeof error !== 'object' || error === null || !('statusCode' in error)) return null;

    return typeof error.statusCode === 'number' ? error.statusCode : null;
}
