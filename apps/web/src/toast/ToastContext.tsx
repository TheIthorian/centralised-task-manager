import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Toast } from '@ctm/ui';
import { MissingProviderError } from '../lib/errors.js';

export type ToastAction = { label: string; run: () => void };

export type ToastMessage = {
    id: number;
    title: string;
    description?: string;
    dedupeKey?: string;
    action?: ToastAction;
};

type ShowToastParams = {
    title: string;
    description?: string;
    /** When set, the toast is dropped if one with the same key is already on screen. */
    dedupeKey?: string;
    /** A second call to the server, offered while the toast is up. */
    action?: ToastAction;
};

type ToastContextValue = {
    showToast: (params: ShowToastParams) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const DURATION_MS = 5000;

/** Provides global transient toast notifications. */
export function ToastProvider({ children }: { children: ReactNode }): React.JSX.Element {
    const [toasts, setToasts] = useState<ToastMessage[]>([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number): void => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
    }, []);

    const showToast = ({ title, description, dedupeKey, action }: ShowToastParams): void => {
        const id = nextId.current++;

        setToasts((current) => {
            // One rate-limited page can fail a dozen requests at once; stacking a toast per
            // failure buries the app under identical boxes.
            if (dedupeKey !== undefined && current.some((toast) => toast.dedupeKey === dedupeKey)) return current;

            return [...current, { id, title, description, dedupeKey, action }];
        });

        window.setTimeout(() => dismiss(id), DURATION_MS);
    };

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            <div className="fixed inset-x-0 bottom-20 z-[60] mx-auto flex w-full max-w-sm flex-col gap-3 px-4 md:bottom-6">
                {toasts.map((toast) => (
                    <Toast
                        key={toast.id}
                        title={toast.description ? toast.title : undefined}
                        message={toast.description ?? toast.title}
                        actionLabel={toast.action?.label}
                        onAction={
                            toast.action &&
                            ((): void => {
                                toast.action?.run();
                                dismiss(toast.id);
                            })
                        }
                    />
                ))}
            </div>
        </ToastContext.Provider>
    );
}

/** Returns the toast API. Must be used inside ToastProvider. */
export function useToast(): ToastContextValue {
    const context = useContext(ToastContext);

    if (!context) throw new MissingProviderError({ hook: 'useToast', provider: 'ToastProvider' });

    return context;
}
